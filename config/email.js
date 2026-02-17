const nodemailer = require('nodemailer');
const { logger } = require('../middleware/loggerMiddleware');

// Create transporter
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT,
  secure: process.env.SMTP_PORT == 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  },
  tls: {
    rejectUnauthorized: false
  }
});

// Verify connection
transporter.verify((error, success) => {
  if (error) {
    logger.error(`SMTP connection error: ${error.message}`);
  } else {
    logger.info('SMTP server is ready to send emails');
  }
});

// Email templates
const emailTemplates = {
  welcome: {
    subject: 'Welcome to Multi Vendor Store!',
    html: (data) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Welcome ${data.name}!</h2>
        <p>Thank you for registering with Multi Vendor Store.</p>
        <p>Your account has been created successfully.</p>
        <p>Start exploring our products and vendors now!</p>
        <a href="${process.env.CLIENT_URL}" style="background: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin-top: 20px;">
          Start Shopping
        </a>
        <hr>
        <p style="color: #666; font-size: 12px;">
          If you did not create this account, please ignore this email.
        </p>
      </div>
    `
  },
  passwordReset: {
    subject: 'Password Reset Request',
    html: (data) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Password Reset</h2>
        <p>You requested to reset your password. Click the link below to reset it:</p>
        <a href="${data.resetLink}" style="background: #2196F3; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin: 20px 0;">
          Reset Password
        </a>
        <p>This link will expire in 1 hour.</p>
        <p style="color: #666; font-size: 12px;">
          If you didn't request this, please ignore this email.
        </p>
      </div>
    `
  },
  orderConfirmation: {
    subject: 'Order Confirmation - #{orderId}',
    html: (data) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Order Confirmed!</h2>
        <p>Thank you for your order. Here are your order details:</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Order ID:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.orderId}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Total Amount:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">$${data.totalAmount}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Payment Method:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.paymentMethod}</td>
          </tr>
        </table>
        <a href="${process.env.CLIENT_URL}/orders/${data.orderId}" style="background: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
          View Order Details
        </a>
      </div>
    `
  },
  orderStatusUpdate: {
    subject: 'Order Status Updated - #{orderId}',
    html: (data) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Order Status Updated</h2>
        <p>Your order status has been updated:</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Order ID:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.orderId}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>New Status:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.status}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Updated At:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">${new Date(data.updatedAt).toLocaleString()}</td>
          </tr>
        </table>
        <a href="${process.env.CLIENT_URL}/orders/${data.orderId}" style="background: #2196F3; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
          View Order Details
        </a>
      </div>
    `
  },
  vendorApproval: {
    subject: 'Vendor Account Approved',
    html: (data) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Vendor Account Approved!</h2>
        <p>Congratulations ${data.name}!</p>
        <p>Your vendor account has been approved. You can now start adding products and managing your store.</p>
        <a href="${process.env.CLIENT_URL}/vendor/dashboard" style="background: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin-top: 20px;">
          Go to Vendor Dashboard
        </a>
        <hr>
        <p>Need help? Contact our support team at support@multivendor.com</p>
      </div>
    `
  },
  lowStockAlert: {
    subject: 'Low Stock Alert - #{productName}',
    html: (data) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Low Stock Alert</h2>
        <p>Dear ${data.name},</p>
        <p>Your product <strong>${data.productName}</strong> is running low on stock.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Current Stock:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.currentStock} units</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Product:</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.productName}</td>
          </tr>
        </table>
        <a href="${data.productUrl}" style="background: #FF9800; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
          Update Stock
        </a>
        <hr>
        <p>This is an automated alert. Please update your stock to avoid missing sales.</p>
      </div>
    `
  },
  weeklySalesReport: {
    subject: 'Weekly Sales Report - #{startDate} to #{endDate}',
    html: (data) => `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Weekly Sales Report</h2>
        <p>Dear ${data.name},</p>
        <p>Here's your sales report for the week:</p>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr style="background: #f2f2f2;">
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Metric</strong></td>
            <td style="border: 1px solid #ddd; padding: 8px;"><strong>Value</strong></td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;">Period</td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.startDate} to ${data.endDate}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;">Total Orders</td>
            <td style="border: 1px solid #ddd; padding: 8px;">${data.orderCount}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;">Total Sales</td>
            <td style="border: 1px solid #ddd; padding: 8px;">$${data.totalSales}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;">Average Order Value</td>
            <td style="border: 1px solid #ddd; padding: 8px;">$${data.averageOrderValue}</td>
          </tr>
        </table>
        <a href="${process.env.CLIENT_URL}/vendor/analytics" style="background: #2196F3; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin-top: 20px;">
          View Detailed Analytics
        </a>
        <hr>
        <p style="color: #666; font-size: 12px;">
          This is an automated weekly report. For detailed insights, visit your analytics dashboard.
        </p>
      </div>
    `
  }
};

// Send email function
const sendEmail = async (options) => {
  try {
    const { to, subject, template, context } = options;
    
    if (!emailTemplates[template]) {
      throw new Error(`Template ${template} not found`);
    }

    const templateConfig = emailTemplates[template];
    const html = templateConfig.html(context);
    
    const mailOptions = {
      from: `"${process.env.FROM_NAME}" <${process.env.FROM_EMAIL}>`,
      to,
      subject: templateConfig.subject.replace(/#\{(\w+)\}/g, (match, key) => context[key] || match),
      html
    };

    const info = await transporter.sendMail(mailOptions);
    logger.info(`Email sent to ${to}: ${info.messageId}`);
    
    return {
      success: true,
      messageId: info.messageId
    };
  } catch (error) {
    logger.error(`Error sending email: ${error.message}`);
    throw error;
  }
};

// Send email with attachments
const sendEmailWithAttachments = async (options) => {
  try {
    const { to, subject, html, attachments } = options;
    
    const mailOptions = {
      from: `"${process.env.FROM_NAME}" <${process.env.FROM_EMAIL}>`,
      to,
      subject,
      html,
      attachments
    };

    const info = await transporter.sendMail(mailOptions);
    logger.info(`Email with attachments sent to ${to}: ${info.messageId}`);
    
    return {
      success: true,
      messageId: info.messageId
    };
  } catch (error) {
    logger.error(`Error sending email with attachments: ${error.message}`);
    throw error;
  }
};

// Send bulk email
const sendBulkEmail = async (recipients, template, context) => {
  try {
    const results = [];
    
    for (const recipient of recipients) {
      try {
        const result = await sendEmail({
          to: recipient.email,
          template,
          context: { ...context, name: recipient.name }
        });
        results.push({ email: recipient.email, success: true, ...result });
      } catch (error) {
        results.push({ email: recipient.email, success: false, error: error.message });
      }
    }
    
    return results;
  } catch (error) {
    logger.error(`Error sending bulk email: ${error.message}`);
    throw error;
  }
};

module.exports = {
  sendEmail,
  sendEmailWithAttachments,
  sendBulkEmail,
  emailTemplates
};