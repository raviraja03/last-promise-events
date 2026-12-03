export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class NetworkError extends Error {
  constructor(message = 'Unable to reach the service. Check your connection and try again.') {
    super(message);
    this.name = 'NetworkError';
  }
}
