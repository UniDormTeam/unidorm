import { API_BASE_URL } from "./api";
import {
  getAuthSession,
  getRefreshToken,
  updateAccessToken,
} from "./authSession";

import type { FaultCategory } from "../types/maintenance";

interface CreateMaintenanceRequestData {
  title: string;
  description: string;
  category: FaultCategory;
  room_number?: string;
  image?: File | null;
}

function getApiBaseUrl() {
  return API_BASE_URL.replace(/\/+$/, "");
}

async function refreshAccessToken(): Promise<string> {
  const refresh = getRefreshToken();

  if (!refresh) {
    throw new Error("نشست شما منقضی شده است. دوباره وارد شوید.");
  }

  const response = await fetch(
    `${getApiBaseUrl()}/api/auth/token/refresh/`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh }),
    }
  );

  if (!response.ok) {
    throw new Error("نشست شما منقضی شده است. دوباره وارد شوید.");
  }

  const data: { access: string } = await response.json();

  updateAccessToken(data.access);

  return data.access;
}

async function sendRequest(
  url: string,
  body: FormData,
  accessToken: string
): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body,
  });
}

export async function createMaintenanceRequest(
  organizationId: number,
  data: CreateMaintenanceRequestData
) {
  const session = getAuthSession();

  if (!session) {
    throw new Error("ابتدا وارد حساب کاربری خود شوید.");
  }

  const formData = new FormData();

  formData.append("title", data.title.trim());
  formData.append("description", data.description.trim());
  formData.append("category", data.category);

  if (data.room_number?.trim()) {
    formData.append("room_number", data.room_number.trim());
  }

  if (data.image) {
    formData.append("image", data.image);
  }

  const url =
    `${getApiBaseUrl()}/api/organizations/` +
    `${organizationId}/maintenance-requests/`;

  let response = await sendRequest(
    url,
    formData,
    session.tokens.access
  );

  if (response.status === 401) {
    const newAccessToken = await refreshAccessToken();

    response = await sendRequest(url, formData, newAccessToken);
  }

  const contentType = response.headers.get("content-type");
  const isJson = contentType?.includes("application/json");

  const responseData = isJson
    ? await response.json()
    : null;

  if (!response.ok) {
    const message =
      responseData?.detail ||
      responseData?.title?.[0] ||
      responseData?.description?.[0] ||
      responseData?.category?.[0] ||
      "ثبت درخواست خرابی ناموفق بود.";

    throw new Error(message);
  }

  return responseData;
}