import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { api, authApi } from '@/lib/api';

type Reply =
  | { status: number; data?: unknown }
  | (() => { status: number; data?: unknown });

/** Answers "METHOD /path" with a status and body, like the real API would. */
export class FakeApi {
  readonly calls: {
    method: string;
    url: string;
    body: unknown;
    params?: Record<string, unknown>;
    auth?: string;
  }[] = [];
  private routes = new Map<string, Reply[]>();

  /** Queue a reply; the last one for a route repeats. */
  on(route: string, reply: Reply) {
    const list = this.routes.get(route) ?? [];
    list.push(reply);
    this.routes.set(route, list);
    return this;
  }

  readonly adapter: AxiosAdapter = async (
    config: InternalAxiosRequestConfig,
  ) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = (config.url ?? '').split('?')[0]!;
    const key = `${method} ${url}`;
    const auth = AxiosHeaders.from(config.headers).get('Authorization');
    this.calls.push({
      method,
      url,
      body:
        typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
      params: config.params as Record<string, unknown> | undefined,
      auth: typeof auth === 'string' ? auth : undefined,
    });
    const list = this.routes.get(key);
    if (!list?.length) throw new Error(`FakeApi: no reply for ${key}`);
    const next = list.length > 1 ? list.shift()! : list[0]!;
    const { status, data } = typeof next === 'function' ? next() : next;
    const response: AxiosResponse = {
      data,
      status,
      statusText: String(status),
      headers: {},
      config,
    };
    if (status >= 400) {
      throw new AxiosError(
        `Request failed with status code ${status}`,
        String(status),
        config,
        null,
        response,
      );
    }
    return response;
  };

  /** Route both API clients through this fake. */
  install() {
    api.defaults.adapter = this.adapter;
    authApi.defaults.adapter = this.adapter;
    return this;
  }
}
