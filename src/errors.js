/**
 * Application error types.
 *
 * `expose` controls whether the message is safe to return to a client. Upstream
 * and internal errors should stay in server logs.
 */

class AppError extends Error {
    constructor(message, options = {}) {
        super(message, options.cause ? { cause: options.cause } : undefined);
        this.name = this.constructor.name;
        this.status = options.status || 500;
        this.code = options.code || 'internal_error';
        this.expose = options.expose === true;
    }
}

class ValidationError extends AppError {
    constructor(message, options = {}) {
        super(message, {
            ...options,
            status: 400,
            code: options.code || 'invalid_request',
            expose: true
        });
    }
}

class AuthError extends AppError {
    constructor(message = 'Addon key missing or invalid.', options = {}) {
        super(message, {
            ...options,
            status: 401,
            code: 'unauthorized',
            expose: true
        });
    }
}

class UpstreamError extends AppError {
    constructor(message = 'Upstream request failed.', options = {}) {
        super(message, {
            ...options,
            status: 502,
            code: 'upstream_error',
            expose: false
        });
    }
}

module.exports = {
    AppError,
    AuthError,
    UpstreamError,
    ValidationError
};
