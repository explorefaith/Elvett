export class ApiError extends Error {
  status: number;
  errors?: string[];

  constructor(status: number, message: string, errors?: string[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export function fail(message: string, status = 400, errors?: string[]): never {
  throw new ApiError(status, message, errors);
}
