export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'LEVELUP API',
    version: '2.0.0-alpha.1',
    description:
      'Phase 2A backend foundation for LEVELUP providing health checks, server-managed session authentication (Argon2id + HttpOnly cookies), and Firebase Bearer ID token verification backed by PostgreSQL (Drizzle ORM).',
  },
  servers: [{ url: '/api', description: 'Same-origin API base path' }],
  tags: [
    { name: 'System', description: 'Operational health endpoints' },
    { name: 'Auth', description: 'Registration, login, logout, and current user identity' },
  ],
  components: {
    securitySchemes: {
      sessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'levelup_session',
        description: 'Server-managed opaque HttpOnly session cookie (stored SHA-256 hashed in PostgreSQL).',
      },
      firebaseBearer: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Short-lived Firebase Authentication ID token verified cryptographically via Firebase Admin SDK.',
      },
    },
    schemas: {
      PublicUser: {
        type: 'object',
        required: ['id', 'name', 'email', 'track', 'pointsBalance', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Aarav Mehta' },
          email: { type: 'string', format: 'email', example: 'aarav@example.com' },
          track: { type: 'string', example: 'SDE & AI Engineering' },
          pointsBalance: { type: 'integer', example: 0 },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 80 },
          email: { type: 'string', format: 'email', maxLength: 254 },
          password: {
            type: 'string',
            minLength: 10,
            maxLength: 128,
            description: 'Must contain uppercase, lowercase, and numeric characters.',
          },
          track: { type: 'string', minLength: 2, maxLength: 80 },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 1 },
        },
      },
      ErrorEnvelope: {
        type: 'object',
        required: ['success', 'error'],
        properties: {
          success: { type: 'boolean', const: false },
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    field: { type: 'string' },
                    message: { type: 'string' },
                  },
                },
              },
            },
          },
          requestId: { type: 'string', format: 'uuid' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'API health check',
        responses: {
          '200': {
            description: 'Service is running',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', const: true },
                    data: {
                      type: 'object',
                      properties: {
                        status: { type: 'string', example: 'ok' },
                        service: { type: 'string', example: 'levelup-api' },
                        timestamp: { type: 'string', format: 'date-time' },
                        uptimeSeconds: { type: 'integer' },
                      },
                    },
                    requestId: { type: 'string', format: 'uuid' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user account',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/RegisterRequest' } },
          },
        },
        responses: {
          '201': {
            description: 'Account created and HttpOnly session cookie issued',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', const: true },
                    data: {
                      type: 'object',
                      properties: {
                        user: { $ref: '#/components/schemas/PublicUser' },
                        expiresAt: { type: 'string', format: 'date-time' },
                      },
                    },
                  },
                },
              },
            },
          },
          '400': { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
          '409': { description: 'Email already registered', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
          '429': { description: 'Rate limit exceeded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in with email and password',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } },
          },
        },
        responses: {
          '200': { description: 'Authenticated; fresh session cookie issued (old session invalidated)' },
          '400': { description: 'Validation error' },
          '401': { description: 'Invalid credentials' },
          '429': { description: 'Rate limit exceeded' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Invalidate server-side session and clear cookie',
        responses: {
          '200': { description: 'Session invalidated and cookie cleared' },
          '403': { description: 'CSRF validation rejected' },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Return current authenticated user public profile',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: {
          '200': { description: 'Authenticated user public profile' },
          '401': { description: 'Unauthorized or expired session/token' },
        },
      },
    },
    '/dashboard/overview': {
      get: {
        tags: ['Dashboard'],
        summary: 'Unified personalized Command Center overview computed from live PostgreSQL records',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        parameters: [
          { name: 'today', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'tzOffsetMinutes', in: 'query', schema: { type: 'integer', minimum: -840, maximum: 840 } },
        ],
        responses: {
          '200': { description: 'Personalized dashboard metrics, daily progress, streak, weekly focus, skills, missions, activity, and achievements' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/performance/analytics': {
      get: {
        tags: ['Performance'],
        summary: 'Performance Intelligence analytics computed strictly from live PostgreSQL records',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        parameters: [
          { name: 'today', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'tzOffsetMinutes', in: 'query', schema: { type: 'integer', minimum: -840, maximum: 840 } },
          { name: 'days', in: 'query', schema: { type: 'integer', enum: [7, 14, 30] } },
        ],
        responses: {
          '200': { description: 'Progress overview, daily/weekly trends, skill analytics, and timestamped activity history' },
          '400': { description: 'Invalid query parameters' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/mission-control/summary': {
      get: {
        tags: ['Mission Control'],
        summary: 'Aggregated Mission Control analytics computed from live PostgreSQL records',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Status breakdowns, overdue count, time totals, points balance' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/goals': {
      get: {
        tags: ['Goals'],
        summary: 'List goals with computed progress, search, status/priority filter, and sorting',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'List of user goals' }, '401': { description: 'Unauthorized' } },
      },
      post: {
        tags: ['Goals'],
        summary: 'Create a goal',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '201': { description: 'Goal created' }, '400': { description: 'Validation error' } },
      },
    },
    '/goals/{id}': {
      get: {
        tags: ['Goals'],
        summary: 'Get goal details with connected missions',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Goal detail' }, '404': { description: 'Not found' } },
      },
      patch: {
        tags: ['Goals'],
        summary: 'Update goal fields',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Goal updated' }, '404': { description: 'Not found' } },
      },
      delete: {
        tags: ['Goals'],
        summary: 'Delete goal (returns 409 when missions depend on it)',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Goal deleted' }, '409': { description: 'Goal has linked missions' } },
      },
    },
    '/missions': {
      get: {
        tags: ['Missions'],
        summary: 'List missions with computed completion, search, filters, and sorting',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'List of user missions' } },
      },
      post: {
        tags: ['Missions'],
        summary: 'Create mission (validates goal ownership)',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '201': { description: 'Mission created' }, '404': { description: 'Referenced goal not found' } },
      },
    },
    '/missions/{id}': {
      get: {
        tags: ['Missions'],
        summary: 'Get mission details with linked objectives',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Mission detail' }, '404': { description: 'Not found' } },
      },
      patch: {
        tags: ['Missions'],
        summary: 'Update mission fields',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Mission updated' } },
      },
      delete: {
        tags: ['Missions'],
        summary: 'Delete mission (returns 409 when objectives depend on it)',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Mission deleted' }, '409': { description: 'Mission has linked objectives' } },
      },
    },
    '/skills': {
      get: {
        tags: ['Skills'],
        summary: 'List skills with objective counts, search, category filter, and sorting',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'List of user skills' } },
      },
      post: {
        tags: ['Skills'],
        summary: 'Create skill (unique per user name)',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '201': { description: 'Skill created' }, '409': { description: 'Duplicate skill name' } },
      },
    },
    '/skills/{id}': {
      get: {
        tags: ['Skills'],
        summary: 'Get skill details with linked objectives',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Skill detail' } },
      },
      patch: {
        tags: ['Skills'],
        summary: 'Update skill fields',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Skill updated' } },
      },
      delete: {
        tags: ['Skills'],
        summary: 'Delete skill and safely unlink connected objectives inside a transaction',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Skill deleted with unlinked objective count' } },
      },
    },
    '/objectives': {
      get: {
        tags: ['Objectives'],
        summary: 'List objectives with full lineage, search, filters, and sorting',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'List of user objectives' } },
      },
      post: {
        tags: ['Objectives'],
        summary: 'Create objective (validates mission & skill ownership)',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '201': { description: 'Objective created' } },
      },
    },
    '/objectives/{id}': {
      get: {
        tags: ['Objectives'],
        summary: 'Get objective details with Goal → Mission → Skill lineage',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Objective detail' } },
      },
      patch: {
        tags: ['Objectives'],
        summary: 'Update objective fields, notes, actual minutes, status, or links',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Objective updated' } },
      },
      delete: {
        tags: ['Objectives'],
        summary: 'Delete objective and unlink focus sessions safely',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Objective deleted' } },
      },
    },
    '/objectives/{id}/complete': {
      post: {
        tags: ['Objectives'],
        summary: 'Complete objective transactionally and award points idempotently',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Objective completed with pointsAwarded and updated balance' } },
      },
    },
    '/objectives/{id}/reopen': {
      post: {
        tags: ['Objectives'],
        summary: 'Reopen completed objective back to IN_PROGRESS or NOT_STARTED',
        security: [{ sessionCookie: [] }, { firebaseBearer: [] }],
        responses: { '200': { description: 'Objective reopened' } },
      },
    },
  },
} as const;
