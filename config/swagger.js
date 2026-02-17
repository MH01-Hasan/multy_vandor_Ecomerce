import swaggerJsdoc from 'swagger-jsdoc';

const setupSwagger = () => {
  const options = {
    definition: {
      openapi: '3.0.0',
      info: {
        title: 'Multi-Vendor E-commerce API',
        version: '1.0.0',
        description: 'Complete multi-vendor e-commerce backend API documentation',
        contact: {
          name: 'API Support',
          email: 'support@multivendor.com'
        },
        license: {
          name: 'MIT',
          url: 'https://opensource.org/licenses/MIT'
        }
      },
      servers: [
        {
          url: process.env.BASE_URL || 'http://localhost:5000',
          description: 'Development server'
        },
        {
          url: 'https://api.multivendor.com',
          description: 'Production server'
        }
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT'
          }
        },
        schemas: {
          User: {
            type: 'object',
            properties: {
              _id: { type: 'string' },
              name: { type: 'string' },
              email: { type: 'string' },
              role: { type: 'string', enum: ['user', 'vendor', 'admin'] },
              avatar: { type: 'string' },
              isActive: { type: 'boolean' },
              createdAt: { type: 'string', format: 'date-time' }
            }
          },
          Product: {
            type: 'object',
            properties: {
              _id: { type: 'string' },
              name: { type: 'string' },
              description: { type: 'string' },
              price: { type: 'number' },
              category: { type: 'string' },
              vendor: { type: 'string' },
              images: { type: 'array', items: { type: 'string' } },
              stock: { type: 'number' },
              averageRating: { type: 'number' },
              status: { type: 'string', enum: ['draft', 'published', 'out_of_stock', 'discontinued'] }
            }
          },
          Order: {
            type: 'object',
            properties: {
              _id: { type: 'string' },
              orderId: { type: 'string' },
              user: { type: 'string' },
              items: { type: 'array' },
              totalAmount: { type: 'number' },
              status: { type: 'string' },
              shippingAddress: { type: 'object' },
              paymentMethod: { type: 'string' }
            }
          },
          Error: {
            type: 'object',
            properties: {
              success: { type: 'boolean' },
              message: { type: 'string' },
              errors: { type: 'array', items: { type: 'string' } }
            }
          }
        }
      },
      security: [
        {
          bearerAuth: []
        }
      ]
    },
    apis: ['./routes/*.js', './models/*.js']
  };

  return swaggerJsdoc(options);
};

export default { setupSwagger };