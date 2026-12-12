import type { LoginResponse } from "../types/user";
import { apiFetch } from "./http";

export type LoginCredentials = {
  username: string;
  password: string;
};

/**
 * ورود به سامانه با نام کاربری و رمز عبور.
 * پاسخ شامل توکن‌های JWT، اطلاعات کاربر، سازمان‌ها و دسترسی‌هاست.
 * خطاهای اعتبارسنجی (مثل رمز اشتباه) با پیام فارسی از لایه‌ی http پرتاب می‌شوند.
 */
export async function login(
  credentials: LoginCredentials
): Promise<LoginResponse> {
  return apiFetch<LoginResponse>("/api/auth/login/", {
    method: "POST",
    body: credentials,
    auth: false,
  });
}

/**
 * خروج از حساب: refresh token در سرور بلک‌لیست می‌شود.
 * اگر نشست محلی وجود نداشته باشد درخواست تمدید توکن اجرا نمی‌شود.
 */
export async function logout(refresh: string): Promise<void> {
  await apiFetch("/api/auth/logout/", {
    method: "POST",
    body: { refresh },
    retryOnUnauthorized: false,
  });
}
