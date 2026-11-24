import createClient from "openapi-fetch";

import type { components, paths } from "./schema";

export type { components, paths };

/** Corpo de erro RFC 9457 retornado pela API (application/problem+json). */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  request_id?: string | null;
  errors?: { campo: string; mensagem: string }[];
}

/**
 * Cliente tipado da API v1. `baseUrl` vazio usa a mesma origem (proxy /api/v1),
 * mantendo cookies HttpOnly e evitando CORS.
 */
export function createApiClient(baseUrl = "") {
  return createClient<paths>({ baseUrl, credentials: "include" });
}
