# مستند API پروژه مدیریت خوابگاه

> این مستند بر اساس فایل‌های فعلی `accounts/urls.py`،
> `accounts/views.py`، `accounts/serializers.py`، `accounts/utils.py` و
> فایل‌های متناظر اپ `organizations` تهیه شده است.
>
> **محدوده:** احراز هویت و مدیریت سازمان، مدیران سازمان و اعضا. APIهای
> تعمیرات/گزارش خرابی در فایل‌های بررسی‌شده‌ی این مستند نبودند و عمداً مستند
> نشده‌اند.
>
> **نکته نسخه:** نمونه‌ها قرارداد کدهای بررسی‌شده هستند. اگر بعد از این
> فایل‌ها تغییراتی در View یا Serializer اعمال شده باشد، پاسخ واقعی سرور
> ممکن است متفاوت باشد.

------------------------------------------------------------------------

## 1. قرارداد عمومی

### آدرس پایه

مسیرهای زیر بر اساس کامنت‌ها و مسیرهای پروژه نوشته شده‌اند:

-   احراز هویت: `/api/auth/`
-   سازمان‌ها: `/api/organizations/`

### فرمت درخواست و پاسخ

-   درخواست‌های معمولی JSON باید با هدر `Content-Type: application/json`
    ارسال شوند.
-   پاسخ‌های API معمولاً JSON هستند.
-   مسیر آپلود فایل از `multipart/form-data` استفاده می‌کند.
-   مسیرهای محافظت‌شده به JWT نیاز دارند.

### احراز هویت با JWT

بعد از ورود موفق، `access` و `refresh` دریافت می‌کنی. برای endpointهای
محافظت‌شده، access token را این‌طور بفرست:

``` http
Authorization: Bearer <access_token>
```

نقش‌های اصلی حساب کاربری:

  مقدار `role`   معنی
  -------------- ---------------
  `manager`      مدیر
  `student`      دانشجو
  `facilities`   مسئول تأسیسات
  `internet`     مسئول اینترنت

نقش عضویت در سازمان نیز یکی از این مقادیر است:

-   `student`
-   `facilities`
-   `internet`

مدیر سازمان از طریق تخصیص `OrganizationManager` به سازمان متصل می‌شود، نه
از طریق نقش عضویت `OrganizationMembership`.

------------------------------------------------------------------------

# 2. APIهای احراز هویت و حساب کاربری

## 2.1 ورود

**POST** `/api/auth/login/`

ورود با نام کاربری و رمز عبور.

### ورودی

``` json
{
  "username": "student-1402",
  "password": "StrongPassword123"
}
```

### خروجی موفق --- `200 OK`

``` json
{
  "tokens": {
    "access": "<access_token>",
    "refresh": "<refresh_token>"
  },
  "user": {
    "id": 12,
    "username": "student-1402",
    "first_name": "علی",
    "last_name": "رضایی",
    "full_name": "علی رضایی",
    "email": "",
    "phone_number": "09120000000",
    "role": "student",
    "role_display": "دانشجو",
    "profile": {
      "student_number": "14020001",
      "is_dorm_resident": true,
      "dormitory_name": "خوابگاه الف",
      "building": "ساختمان ۱",
      "room_number": "۱۲",
      "phone_number": "09120000000"
    }
  },
  "organizations": [
    {
      "organization_id": 3,
      "organization_name": "خوابگاه الف",
      "membership_role": "student",
      "membership_role_display": "دانشجو",
      "room_number": "۱۲",
      "is_default": true
    }
  ],
  "special_assignments": [],
  "capabilities": {
    "is_system_admin": false,
    "can_manage_organizations": false,
    "can_report_faults": true,
    "fault_panels": [],
    "has_booking_panel": false
  }
}
```

### توضیحات

-   `tokens.access`: برای درخواست‌های احراز هویت‌شده استفاده می‌شود.
-   `tokens.refresh`: برای گرفتن access token جدید استفاده می‌شود.
-   `user.profile`: بسته به نقش کاربر متفاوت است.
-   `organizations`: سازمان‌هایی که کاربر در آن‌ها مدیر یا عضو است.
-   `is_default`: اولین سازمان در فهرست به‌عنوان سازمان پیش‌فرض علامت
    می‌خورد.
-   `special_assignments` در نسخه فعلی همیشه آرایه خالی است.
-   `has_booking_panel` در نسخه فعلی همیشه `false` است.

ساختار `profile` بر اساس نقش:

**دانشجو:**

``` json
{
  "student_number": "14020001",
  "is_dorm_resident": true,
  "dormitory_name": "خوابگاه الف",
  "building": "ساختمان ۱",
  "room_number": "۱۲",
  "phone_number": "09120000000"
}
```

**مدیر:**

``` json
{
  "job_title": "مدیر خوابگاه",
  "national_code": "0012345678",
  "phone_number": "09120000000"
}
```

**مسئول تأسیسات یا اینترنت:**

``` json
{
  "phone_number": "09120000000"
}
```

### خطاهای مهم

رمز یا نام کاربری اشتباه --- `401`:

``` json
{
  "detail": "نام کاربری یا رمز عبور اشتباه است."
}
```

حساب غیرفعال --- `403`:

``` json
{
  "detail": "این حساب کاربری غیرفعال شده است."
}
```

------------------------------------------------------------------------

## 2.2 ثبت‌نام مدیر

**POST** `/api/auth/register/`

مسیر جایگزین و هم‌ارز:

**POST** `/api/auth/register/manager/`

هر دو مسیر یک View را اجرا می‌کنند. این endpoint عمومی است و فقط حساب با
نقش `manager` می‌سازد.

### ورودی

``` json
{
  "username": "manager01",
  "password": "StrongPassword123",
  "first_name": "محمد",
  "last_name": "احمدی",
  "email": "manager@example.com",
  "phone_number": "09120000000",
  "job_title": "مدیر خوابگاه",
  "national_code": "0012345678"
}
```

### فیلدها

  فیلد              وضعیت
  ----------------- ----------------------------------------------
  `username`        الزامی
  `password`        الزامی؛ اعتبارسنجی رمز Django اجرا می‌شود
  `first_name`      الزامی
  `last_name`       الزامی
  `email`           اختیاری
  `phone_number`    اختیاری
  `job_title`       الزامی
  `national_code`   الزامی؛ باید ۱۰ رقم عددی باشد و تکراری نباشد

### خروجی موفق --- `201 Created`

``` json
{
  "message": "ثبت‌نام مدیر با موفقیت انجام شد.",
  "tokens": {
    "access": "<access_token>",
    "refresh": "<refresh_token>"
  },
  "user": {
    "id": 20,
    "username": "manager01",
    "first_name": "محمد",
    "last_name": "احمدی",
    "full_name": "محمد احمدی",
    "email": "manager@example.com",
    "phone_number": "09120000000",
    "role": "manager",
    "role_display": "مدیر",
    "profile": {
      "job_title": "مدیر خوابگاه",
      "national_code": "0012345678",
      "phone_number": "09120000000"
    }
  },
  "organizations": [],
  "special_assignments": [],
  "capabilities": {
    "is_system_admin": false,
    "can_manage_organizations": true,
    "can_report_faults": false,
    "fault_panels": [],
    "has_booking_panel": false
  }
}
```

ساختار `user`، `organizations` و `capabilities` همان ساختار endpoint
ورود است.

------------------------------------------------------------------------

## 2.3 تمدید access token

**POST** `/api/auth/token/refresh/`

این مسیر از `TokenRefreshView` کتابخانه Simple JWT استفاده می‌کند.

### ورودی

``` json
{
  "refresh": "<refresh_token>"
}
```

### خروجی معمول موفق

``` json
{
  "access": "<new_access_token>"
}
```

رفتار دقیق چرخش refresh token به تنظیمات Simple JWT پروژه وابسته است.

------------------------------------------------------------------------

## 2.4 خروج از حساب

**POST** `/api/auth/logout/`

نیازمند access token معتبر است. refresh token ارسالی را blacklist می‌کند.

### ورودی

``` json
{
  "refresh": "<refresh_token>"
}
```

### خروجی موفق --- `205 Reset Content`

``` json
{
  "message": "خروج از حساب کاربری با موفقیت انجام شد."
}
```

### خطاها

اگر refresh ارسال نشود --- `400`:

``` json
{
  "detail": "ارسال refresh token الزامی است."
}
```

اگر refresh نامعتبر یا منقضی باشد --- `400`:

``` json
{
  "detail": "توکن نامعتبر یا منقضی شده است."
}
```

------------------------------------------------------------------------

## 2.5 دریافت پروفایل کاربر جاری

**GET** `/api/auth/me/`

نیازمند access token است.

### ورودی

بدنه ندارد.

### خروجی موفق --- `200 OK`

``` json
{
  "id": 12,
  "username": "student-1402",
  "first_name": "علی",
  "last_name": "رضایی",
  "full_name": "علی رضایی",
  "email": "",
  "phone_number": "09120000000",
  "role": "student",
  "role_display": "دانشجو",
  "profile": {
    "student_number": "14020001",
    "is_dorm_resident": true,
    "dormitory_name": "خوابگاه الف",
    "building": "ساختمان ۱",
    "room_number": "۱۲",
    "phone_number": "09120000000"
  },
  "organizations": [
    {
      "organization_id": 3,
      "organization_name": "خوابگاه الف",
      "membership_role": "student",
      "membership_role_display": "دانشجو",
      "room_number": "۱۲",
      "is_default": true
    }
  ]
}
```

`profile` و `organizations` با همان منطق توضیح‌داده‌شده در endpoint ورود
ساخته می‌شوند.

------------------------------------------------------------------------

## 2.6 ویرایش پروفایل کاربر جاری

**PATCH** `/api/auth/me/`

نیازمند access token است. این مسیر از `MeSerializer` استفاده می‌کند.

### ورودی نمونه

``` json
{
  "first_name": "علی",
  "last_name": "رضایی",
  "email": "ali@example.com",
  "phone_number": "09121111111"
}
```

### فیلدهای قابل ویرایش

-   `first_name`
-   `last_name`
-   `email`
-   `phone_number`

فیلدهای `id`، `username`، `role` و `role_display` فقط خواندنی هستند.

### خروجی

همان ساختار کامل GET `/api/auth/me/`، با اطلاعات به‌روزشده.

------------------------------------------------------------------------

## 2.7 تغییر رمز عبور

**POST** `/api/auth/change-password/`

نیازمند access token است.

### ورودی

``` json
{
  "current_password": "OldPassword123",
  "new_password": "NewStrongPassword456"
}
```

### خروجی موفق --- `200 OK`

``` json
{
  "message": "رمز عبور با موفقیت تغییر کرد."
}
```

### قواعد اعتبارسنجی

-   رمز فعلی باید صحیح باشد.
-   رمز جدید باید از اعتبارسنجی رمز Django عبور کند.
-   رمز جدید نباید با رمز فعلی برابر باشد.

------------------------------------------------------------------------

## 2.8 فهرست کاربران برای ادمین کل

**GET** `/api/auth/users/`

فقط ادمین کل (`IsSystemAdmin`) مجاز است.

### فیلتر اختیاری

``` http
GET /api/auth/users/?role=student
```

مقادیر رایج `role`:

-   `manager`
-   `student`
-   `facilities`
-   `internet`

### خروجی

آرایه‌ای از کاربران با ساختار `MeSerializer`:

``` json
[
  {
    "id": 12,
    "username": "student-1402",
    "first_name": "علی",
    "last_name": "رضایی",
    "full_name": "علی رضایی",
    "email": "",
    "phone_number": "09120000000",
    "role": "student",
    "role_display": "دانشجو",
    "profile": {
      "student_number": "14020001",
      "is_dorm_resident": true,
      "dormitory_name": "خوابگاه الف",
      "building": "ساختمان ۱",
      "room_number": "۱۲",
      "phone_number": "09120000000"
    },
    "organizations": []
  }
]
```

------------------------------------------------------------------------

## 2.9 ساخت کاربر توسط ادمین کل

**POST** `/api/auth/users/create/`

فقط ادمین کل مجاز است.

این endpoint برای ساخت حساب مستقل استفاده می‌شود؛ ساخت عضو از طریق مدیر
سازمان مسیر جداگانه‌ای دارد.

### ورودی عمومی

``` json
{
  "username": "new-user",
  "password": "StrongPassword123",
  "first_name": "نام",
  "last_name": "نام خانوادگی",
  "email": "user@example.com",
  "phone_number": "09120000000",
  "role": "student"
}
```

### فیلدهای تکمیلی مدیر

برای `role: "manager"`، این فیلدها الزامی‌اند:

``` json
{
  "national_code": "0012345678",
  "job_title": "مدیر خوابگاه"
}
```

### فیلدهای تکمیلی دانشجو

برای `role: "student"`، `student_number` الزامی است:

``` json
{
  "student_number": "14020001",
  "is_dorm_resident": true,
  "dormitory_name": "خوابگاه الف",
  "building": "ساختمان ۱",
  "room_number": "۱۲"
}
```

### نمونه کامل ساخت دانشجو

``` json
{
  "username": "student-1402",
  "password": "StrongPassword123",
  "first_name": "علی",
  "last_name": "رضایی",
  "email": "ali@example.com",
  "phone_number": "09120000000",
  "role": "student",
  "student_number": "14020001",
  "is_dorm_resident": true,
  "dormitory_name": "خوابگاه الف",
  "building": "ساختمان ۱",
  "room_number": "۱۲"
}
```

### نمونه کامل ساخت مدیر

``` json
{
  "username": "manager01",
  "password": "StrongPassword123",
  "first_name": "محمد",
  "last_name": "احمدی",
  "phone_number": "09120000000",
  "role": "manager",
  "national_code": "0012345678",
  "job_title": "مدیر خوابگاه"
}
```

### خروجی موفق --- `201 Created`

``` json
{
  "id": 25,
  "username": "student-1402",
  "full_name": "علی رضایی",
  "role": "student",
  "role_display": "دانشجو"
}
```

------------------------------------------------------------------------

# 3. APIهای مدیریت سازمان‌ها

## 3.1 فهرست سازمان‌های کاربر

**GET** `/api/organizations/`

نیازمند access token است.

### ورودی

بدنه ندارد.

### دسترسی

-   ادمین کل: همه سازمان‌ها
-   مدیر: سازمان‌هایی که به او تخصیص داده شده‌اند
-   دانشجو و مسئولین: سازمان‌هایی که عضویت فعال دارند

### خروجی

آرایه‌ای از سازمان‌ها با ساختار زیر:

``` json
[
  {
    "id": 3,
    "name": "خوابگاه الف",
    "description": "خوابگاه دانشجویی",
    "location": "تهران",
    "is_active": true,
    "managers": [
      {
        "id": 5,
        "organization": 3,
        "manager": 20,
        "manager_name": "محمد احمدی",
        "assigned_at": "2026-01-10T10:00:00Z"
      }
    ],
    "stats": {
      "total_members": 120,
      "total_students": 110,
      "total_staff": 10,
      "open_faults": 4
    },
    "my_role": "manager",
    "created_at": "2026-01-01T10:00:00Z",
    "updated_at": "2026-01-10T10:00:00Z"
  }
]
```

### معنی `stats`

  -----------------------------------------------------------------------
  فیلد                                معنی
  ----------------------------------- -----------------------------------
  `total_members`                     تعداد عضویت‌های فعال

  `total_students`                    تعداد دانشجویان عضو فعال

  `total_staff`                       تعداد اعضای فعال با نقش تأسیسات یا
                                      اینترنت

  `open_faults`                       درخواست‌های تعمیراتی به‌جز وضعیت‌های
                                      پایانی `resolved`، `rejected`،
                                      `irrelevant` و `cancelled`
  -----------------------------------------------------------------------

مقادیر ممکن `my_role` طبق Serializer:

-   `admin`
-   `manager`
-   `student`
-   `facilities`
-   `internet`
-   `none`

------------------------------------------------------------------------

## 3.2 ساخت سازمان

**POST** `/api/organizations/`

فقط مدیر یا ادمین کل مجاز است.

### ورودی

``` json
{
  "name": "خوابگاه ب",
  "description": "خوابگاه دانشجویان",
  "location": "تهران",
  "is_active": true
}
```

### فیلدها

-   `name`: نام سازمان
-   `description`: توضیحات
-   `location`: محل
-   `is_active`: وضعیت فعال بودن

### خروجی

ساختار کامل سازمان، مشابه خروجی بخش 3.1، با کد `201 Created`.

اگر سازنده نقش `manager` داشته باشد، همان کاربر به‌عنوان مدیر سازمان نیز
ثبت می‌شود.

------------------------------------------------------------------------

## 3.3 مشاهده جزئیات سازمان

**GET** `/api/organizations/{organization_id}/`

مثال:

``` http
GET /api/organizations/3/
```

نیازمند عضویت در سازمان، تخصیص به‌عنوان مدیر، یا دسترسی ادمین کل است.

### خروجی

یک شیء سازمان با همان ساختار بخش 3.1.

------------------------------------------------------------------------

## 3.4 ویرایش سازمان

**PATCH** `/api/organizations/{organization_id}/`

فقط مدیر همان سازمان یا ادمین کل مجاز است.

### ورودی نمونه

``` json
{
  "description": "توضیحات جدید خوابگاه",
  "location": "تهران، منطقه ۲",
  "is_active": true
}
```

می‌توان فقط فیلدهای موردنیاز را ارسال کرد.

### خروجی

شیء کامل سازمان با مقادیر جدید.

------------------------------------------------------------------------

# 4. APIهای اعضای سازمان

در این بخش `{organization_id}` شناسه سازمان است.

## 4.1 فهرست اعضای سازمان

**GET** `/api/organizations/{organization_id}/members/`

### فیلتر اختیاری بر اساس نقش عضویت

``` http
GET /api/organizations/3/members/?role=student
```

مقادیر `role`:

-   `student`
-   `facilities`
-   `internet`

فقط مدیر همان سازمان یا ادمین کل مجاز است.

### خروجی نمونه

``` json
[
  {
    "id": 31,
    "user_id": 12,
    "username": "student-1402",
    "full_name": "علی رضایی",
    "phone_number": "09120000000",
    "membership_role": "student",
    "membership_role_display": "دانشجو",
    "room_number": "۱۲",
    "student_number": "14020001",
    "dormitory_name": "خوابگاه الف",
    "building": "ساختمان ۱",
    "is_active": true,
    "joined_at": "2026-01-10T10:00:00Z"
  }
]
```

فیلدهای اطلاعات دانشجویی برای کاربرانی که StudentProfile ندارند ممکن است
رشته خالی باشند.

------------------------------------------------------------------------

## 4.2 افزودن یک عضو به سازمان

**POST** `/api/organizations/{organization_id}/members/`

فقط مدیر همان سازمان یا ادمین کل مجاز است.

اگر حسابی با `username` وجود داشته باشد، همان حساب به سازمان متصل می‌شود؛
در غیر این صورت حساب جدید ساخته می‌شود.

### ورودی نمونه دانشجو

``` json
{
  "username": "14020001",
  "first_name": "علی",
  "last_name": "رضایی",
  "phone_number": "09120000000",
  "membership_role": "student",
  "room_number": "۱۲",
  "is_dorm_resident": true,
  "dormitory_name": "خوابگاه الف",
  "building": "ساختمان ۱"
}
```

### ورودی نمونه مسئول تأسیسات

``` json
{
  "username": "facility01",
  "first_name": "رضا",
  "last_name": "محمدی",
  "phone_number": "09121111111",
  "membership_role": "facilities",
  "room_number": ""
}
```

### ورودی نمونه مسئول اینترنت

``` json
{
  "username": "internet01",
  "first_name": "حسین",
  "last_name": "کریمی",
  "phone_number": "09122222222",
  "membership_role": "internet"
}
```

### فیلدهای ورودی

  فیلد                 وضعیت
  -------------------- ---------------------------
  `username`           الزامی
  `first_name`         اختیاری
  `last_name`          اختیاری
  `phone_number`       اختیاری
  `membership_role`    اختیاری؛ پیش‌فرض `student`
  `room_number`        اختیاری
  `is_dorm_resident`   اختیاری؛ پیش‌فرض `false`
  `dormitory_name`     اختیاری
  `building`           اختیاری

### خروجی موفق --- `201 Created`

``` json
{
  "membership_id": 31,
  "account_status": "CREATED_AND_ATTACHED",
  "user": {
    "id": 12,
    "username": "14020001",
    "full_name": "علی رضایی"
  },
  "membership_role": "student",
  "membership_role_display": "دانشجو",
  "room_number": "۱۲"
}
```

مقادیر `account_status` در کد بررسی‌شده:

-   `CREATED_AND_ATTACHED`: حساب جدید ساخته و به سازمان متصل شده است.
-   `EXISTING_ATTACHED`: حساب موجود به سازمان متصل شده است.

**نکته مهم:** در نسخه کد بررسی‌شده، رمز اولیه حساب جدیدی که از این مسیر
ساخته می‌شود برابر `username` قرار داده می‌شود. برای حساب موجود رمز تغییر
نمی‌کند.

------------------------------------------------------------------------

## 4.3 افزودن گروهی اعضا با JSON

**POST** `/api/organizations/{organization_id}/members/bulk/`

فقط مدیر همان سازمان یا ادمین کل مجاز است.

### ورودی

بدنه باید یک آرایه غیرخالی با کلید `members` داشته باشد.

``` json
{
  "members": [
    {
      "username": "14020001",
      "first_name": "علی",
      "last_name": "رضایی",
      "membership_role": "student",
      "room_number": "۱۲",
      "is_dorm_resident": true,
      "dormitory_name": "خوابگاه الف",
      "building": "ساختمان ۱"
    },
    {
      "username": "facility01",
      "first_name": "رضا",
      "last_name": "محمدی",
      "membership_role": "facilities"
    }
  ]
}
```

ساختار هر عضو همان ورودی endpoint افزودن یک عضو است.

### خروجی موفق --- `200 OK`

``` json
{
  "summary": {
    "total_processed": 2,
    "created": 2,
    "failed_count": 0
  },
  "results": [
    {
      "membership_id": 31,
      "username": "14020001",
      "full_name": "علی رضایی",
      "membership_role": "student",
      "status": "CREATED_AND_ATTACHED"
    },
    {
      "membership_id": 32,
      "username": "facility01",
      "full_name": "رضا محمدی",
      "membership_role": "facilities",
      "status": "CREATED_AND_ATTACHED"
    }
  ],
  "errors": []
}
```

اگر یک ردیف خطا داشته باشد، پردازش ردیف‌های دیگر ادامه پیدا می‌کند و خطاها
در `errors` برمی‌گردند.

نمونه ساختار خطا:

``` json
{
  "row": 2,
  "data": {
    "username": "duplicate-user",
    "membership_role": "student"
  },
  "errors": {
    "username": [
      "این کاربر از قبل عضو این سازمان است."
    ]
  }
}
```

------------------------------------------------------------------------

## 4.4 حذف عضو از سازمان

**DELETE** `/api/organizations/{organization_id}/members/{member_id}/`

مثال:

``` http
DELETE /api/organizations/3/members/31/
```

فقط مدیر همان سازمان یا ادمین کل مجاز است.

### ورودی

بدنه ندارد.

### خروجی موفق

`204 No Content` --- بدون بدنه.

در کد بررسی‌شده، این endpoint خود رکورد `OrganizationMembership` را حذف
می‌کند؛ غیرفعال‌سازی نرم در نسخه فایل بررسی‌شده پیاده‌سازی نشده است.

------------------------------------------------------------------------

# 5. APIهای مدیران سازمان

## 5.1 فهرست مدیران سازمان

**GET** `/api/organizations/{organization_id}/managers/`

فقط مدیر همان سازمان یا ادمین کل مجاز است.

### ورودی

بدنه ندارد.

### خروجی نمونه

``` json
[
  {
    "id": 5,
    "organization": 3,
    "manager": 20,
    "manager_name": "محمد احمدی",
    "assigned_at": "2026-01-10T10:00:00Z"
  }
]
```

------------------------------------------------------------------------

## 5.2 تخصیص مدیر به سازمان

**POST** `/api/organizations/{organization_id}/managers/`

کاربر موردنظر باید از قبل حسابی با نقش `manager` داشته باشد.

### ورودی

``` json
{
  "manager": 20
}
```

`manager` شناسه کاربر است، نه نام کاربری.

### خروجی موفق --- `201 Created`

``` json
{
  "id": 5,
  "organization": 3,
  "manager": 20,
  "manager_name": "محمد احمدی",
  "assigned_at": "2026-01-10T10:00:00Z"
}
```

اگر این مدیر قبلاً به همین سازمان تخصیص داده شده باشد، خطای اعتبارسنجی
برمی‌گردد.

------------------------------------------------------------------------

## 5.3 حذف تخصیص مدیر از سازمان

**DELETE** `/api/organizations/{organization_id}/managers/{manager_id}/`

مثال:

``` http
DELETE /api/organizations/3/managers/5/
```

در این مسیر `manager_id` شناسه رکورد تخصیص مدیر
(`OrganizationManager.id`) است؛ نه شناسه User.

### ورودی

بدنه ندارد.

### خروجی موفق

`204 No Content` --- بدون بدنه.

در کد بررسی‌شده، رکورد تخصیص مدیر حذف می‌شود.

------------------------------------------------------------------------

# 6. ورود دانشجو از فایل CSV یا Excel

## 6.1 آپلود فایل دانشجویان

**POST** `/api/organizations/{organization_id}/import-students/`

فقط مدیر همان سازمان یا ادمین کل مجاز است.

این endpoint فایل می‌گیرد، نه JSON.

### نوع درخواست

`multipart/form-data`

### نام فیلد فایل

`file`

### فرمت‌های پشتیبانی‌شده

-   `.csv`
-   `.xlsx`
-   `.xlsm`

### ستون‌های قابل تشخیص

نام انگلیسی یا فارسی ستون‌ها قابل استفاده است:

  نام استاندارد        نام‌های فارسی قابل قبول
  -------------------- ------------------------------------
  `student_number`     `شماره دانشجویی`، `شماره_دانشجویی`
  `first_name`         `نام`
  `last_name`          `نام خانوادگی`، `نام_خانوادگی`
  `room_number`        `شماره اتاق`، `شماره_اتاق`
  `building`           `ساختمان`
  `dormitory_name`     `خوابگاه`
  `is_dorm_resident`   `ساکن`

### نمونه CSV

``` csv
student_number,first_name,last_name,room_number,building,dormitory_name,is_dorm_resident
14020001,علی,رضایی,12,ساختمان 1,خوابگاه الف,true
14020002,مریم,محمدی,14,ساختمان 1,خوابگاه الف,true
```

### خروجی موفق --- `200 OK`

``` json
{
  "summary": {
    "total_processed": 2,
    "created": 2,
    "failed_count": 0
  },
  "results": [
    {
      "username": "14020001",
      "full_name": "علی رضایی",
      "status": "CREATED_AND_ATTACHED"
    },
    {
      "username": "14020002",
      "full_name": "مریم محمدی",
      "status": "CREATED_AND_ATTACHED"
    }
  ],
  "errors": []
}
```

مقادیر `status`:

-   `CREATED_AND_ATTACHED`: حساب جدید ساخته شده است.
-   `EXISTING_ATTACHED`: حساب دانشجویی از قبل وجود داشته است.

### خطاهای آپلود

اگر فایل ارسال نشود:

``` json
{
  "detail": "فایل اکسل یا CSV را در فیلد file ارسال کنید."
}
```

اگر فرمت فایل پشتیبانی نشود:

``` json
{
  "detail": "فقط فایل CSV یا XLSX پشتیبانی می‌شود."
}
```

------------------------------------------------------------------------

# 7. خلاصه فهرست endpointها

  --------------------------------------------------------------------------------------------------------
  متد               مسیر                                               کاربرد            دسترسی
  ----------------- -------------------------------------------------- ----------------- -----------------
  POST              `/api/auth/login/`                                 ورود              عمومی

  POST              `/api/auth/register/`                              ثبت‌نام مدیر       عمومی

  POST              `/api/auth/register/manager/`                      ثبت‌نام مدیر، مسیر عمومی
                                                                       جایگزین           

  POST              `/api/auth/token/refresh/`                         تمدید access      refresh token
                                                                       token             

  POST              `/api/auth/logout/`                                خروج و blacklist  کاربر واردشده
                                                                       کردن refresh      

  GET               `/api/auth/me/`                                    مشاهده پروفایل    کاربر واردشده
                                                                       جاری              

  PATCH             `/api/auth/me/`                                    ویرایش پروفایل    کاربر واردشده
                                                                       جاری              

  POST              `/api/auth/change-password/`                       تغییر رمز         کاربر واردشده

  GET               `/api/auth/users/`                                 فهرست کاربران     ادمین کل

  POST              `/api/auth/users/create/`                          ساخت کاربر        ادمین کل

  GET               `/api/organizations/`                              فهرست سازمان‌های   کاربر واردشده
                                                                       قابل دسترس        

  POST              `/api/organizations/`                              ساخت سازمان       مدیر یا ادمین

  GET               `/api/organizations/{id}/`                         جزئیات سازمان     عضو، مدیر یا
                                                                                         ادمین

  PATCH             `/api/organizations/{id}/`                         ویرایش سازمان     مدیر یا ادمین

  GET               `/api/organizations/{id}/members/`                 فهرست اعضا        مدیر یا ادمین

  POST              `/api/organizations/{id}/members/`                 افزودن یک عضو     مدیر یا ادمین

  POST              `/api/organizations/{id}/members/bulk/`            افزودن گروهی با   مدیر یا ادمین
                                                                       JSON              

  DELETE            `/api/organizations/{id}/members/{member_id}/`     حذف عضو           مدیر یا ادمین

  GET               `/api/organizations/{id}/managers/`                فهرست مدیران      مدیر یا ادمین
                                                                       سازمان            

  POST              `/api/organizations/{id}/managers/`                تخصیص مدیر        مدیر یا ادمین

  DELETE            `/api/organizations/{id}/managers/{manager_id}/`   حذف تخصیص مدیر    مدیر یا ادمین

  POST              `/api/organizations/{id}/import-students/`         آپلود CSV/XLSX    مدیر یا ادمین
                                                                       دانشجویان         
  --------------------------------------------------------------------------------------------------------

------------------------------------------------------------------------

# 8. نکات مهم برای اتصال React

1.  بعد از Login، `tokens.access` را برای درخواست‌های محافظت‌شده در هدر
    Bearer بفرست.
2.  `tokens.refresh` را برای تمدید access نگه دار.
3.  برای تعیین داشبورد و سطح دسترسی، از `user.role`، `organizations` و
    `capabilities` استفاده کن.
4.  `membership_role` نقش کاربر در یک سازمان است؛ با `user.role` یکی
    نیست.
5.  برای تخصیص مدیر، مقدار `manager` شناسه User است.
6.  برای حذف مدیر، مقدار URL یعنی `manager_id` شناسه رکورد تخصیص مدیر
    است.
7.  افزودن گروهی JSON و آپلود اکسل دو endpoint جدا هستند.
8.  آپلود اکسل باید با `FormData` و کلید `file` ارسال شود.
9.  پاسخ موفق DELETEها بدنه ندارد و status آن `204` است.
10. در کدهای بررسی‌شده، endpointهای import و افزودن عضو جدید برای حساب‌های
    جدید رمز اولیه را برابر username/شماره دانشجویی قرار می‌دهند؛ این
    موضوع باید در سیاست ورود و تغییر رمز کاربر در نظر گرفته شود.
11. این سند endpointهای تعمیرات را پوشش نمی‌دهد؛ برای اضافه‌کردن آن‌ها باید
    `maintenance/urls.py`، `maintenance/views.py` و Serializerهای مرتبط
    بررسی شوند.
