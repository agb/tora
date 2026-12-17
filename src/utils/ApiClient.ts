/**
 * Generic API client with error handling and retry logic
 */

import { logger } from './logger';

/**
 * API request options
 */
export interface ApiRequestOptions {
  /** Request timeout in milliseconds */
  timeout?: number;
  /** Maximum number of retries */
  maxRetries?: number;
  /** Retry delay in milliseconds */
  retryDelay?: number;
  /** Headers to include in the request */
  headers?: Record<string, string>;
}

/**
 * API response
 */
export interface ApiResponse<T = unknown> {
  /** Response data */
  data: T;
  /** HTTP status code */
  status: number;
  /** Response headers */
  headers: Record<string, string>;
}

/**
 * API error
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly response?: unknown,
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Generic API client
 */
export class ApiClient {
  private defaultTimeout: number;
  private defaultMaxRetries: number;
  private defaultRetryDelay: number;

  constructor(
    defaultTimeout: number = 30000,
    defaultMaxRetries: number = 3,
    defaultRetryDelay: number = 1000
  ) {
    this.defaultTimeout = defaultTimeout;
    this.defaultMaxRetries = defaultMaxRetries;
    this.defaultRetryDelay = defaultRetryDelay;
  }

  /**
   * Make a GET request
   */
  public async get<T = unknown>(
    url: string,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    return this.request<T>(url, 'GET', undefined, options);
  }

  /**
   * Make a POST request
   */
  public async post<T = unknown>(
    url: string,
    data?: unknown,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    return this.request<T>(url, 'POST', data, options);
  }

  /**
   * Make an HTTP request with retry logic
   */
  private async request<T = unknown>(
    url: string,
    method: string,
    data?: unknown,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    const timeout = options?.timeout ?? this.defaultTimeout;
    const maxRetries = options?.maxRetries ?? this.defaultMaxRetries;
    const retryDelay = options?.retryDelay ?? this.defaultRetryDelay;
    const headers = options?.headers ?? {};
    const logUrl = this.getLogUrl(url);

    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          logger.debug(`Retrying API request (attempt ${attempt + 1}/${maxRetries + 1})`, { url: logUrl, method });
          await this.sleep(retryDelay * attempt); // Exponential backoff
        }

        const response = await this.makeRequest<T>(url, method, data, headers, timeout);
        return response;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // Don't retry on client errors (4xx) except for rate limiting (429)
        if (error instanceof ApiError) {
          if (error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 429) {
            throw error; // Don't retry client errors
          }
        }

        if (attempt === maxRetries) {
          logger.error('API request failed after all retries', { url: logUrl, method });
          throw lastError;
        }
      }
    }

    throw lastError || new Error('Request failed');
  }

  /**
   * Make the actual HTTP request
   */
  private async makeRequest<T>(
    url: string,
    method: string,
    data: unknown,
    headers: Record<string, string>,
    timeout: number
  ): Promise<ApiResponse<T>> {
    return new Promise((resolve, reject) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeout);

      // eslint-disable-next-line no-undef
      const requestOptions: RequestInit = {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...headers
        },
        redirect: 'error',
        signal: controller.signal
      };

      if (data && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
        requestOptions.body = typeof data === 'string' ? data : JSON.stringify(data);
      }

      fetch(url, requestOptions)
        .then(async (response) => {
          if (!response.ok) {
            await response.body?.cancel();
            throw new ApiError('Provider request failed', response.status);
          }

          const responseHeaders: Record<string, string> = {};
          response.headers.forEach((value, key) => {
            responseHeaders[key] = value;
          });

          let responseData: T;
          const contentType = response.headers.get('content-type');
          
          if (contentType && contentType.includes('application/json')) {
            responseData = (await response.json()) as T;
          } else {
            responseData = (await response.text()) as unknown as T;
          }

          clearTimeout(timeoutId);
          resolve({
            data: responseData,
            status: response.status,
            headers: responseHeaders
          });
        })
        .catch((error) => {
          clearTimeout(timeoutId);

          if (error.name === 'AbortError') {
            reject(new ApiError('Request timeout', 408));
          } else if (error instanceof ApiError) {
            reject(error);
          } else {
            reject(new ApiError('Network or response error', 0));
          }
        });
    });
  }

  /**
   * Sleep utility for retry delays
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private getLogUrl(value: string): string {
    try {
      const parsed = new URL(value);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return "[invalid-url]";
    }
  }
}
