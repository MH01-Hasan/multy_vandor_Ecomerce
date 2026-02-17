const SSLCommerzPayment = require('sslcommerz-lts');
const { logger } = require('../middleware/loggerMiddleware');

const sslcommerz = new SSLCommerzPayment(
  process.env.SSLCOMMERZ_STORE_ID,
  process.env.SSLCOMMERZ_STORE_PASSWORD,
  process.env.SSLCOMMERZ_IS_SANDBOX === 'true'
);

const sslcommerzConfig = {
  initPayment: async (orderData) => {
    try {
      const data = {
        total_amount: orderData.totalAmount,
        currency: orderData.currency || 'BDT',
        tran_id: orderData.transactionId,
        success_url: `${process.env.BASE_URL}/api/v1/payments/sslcommerz/success`,
        fail_url: `${process.env.BASE_URL}/api/v1/payments/sslcommerz/fail`,
        cancel_url: `${process.env.BASE_URL}/api/v1/payments/sslcommerz/cancel`,
        ipn_url: `${process.env.BASE_URL}/api/v1/payments/sslcommerz/ipn`,
        shipping_method: orderData.shippingMethod || 'NO',
        product_name: orderData.productName || 'Order',
        product_category: orderData.productCategory || 'General',
        product_profile: orderData.productProfile || 'general',
        cus_name: orderData.customerName,
        cus_email: orderData.customerEmail,
        cus_add1: orderData.customerAddress,
        cus_city: orderData.customerCity,
        cus_postcode: orderData.customerPostcode,
        cus_country: orderData.customerCountry,
        cus_phone: orderData.customerPhone,
        ship_name: orderData.shippingName,
        ship_add1: orderData.shippingAddress,
        ship_city: orderData.shippingCity,
        ship_postcode: orderData.shippingPostcode,
        ship_country: orderData.shippingCountry,
        multi_card_name: 'mastercard,visacard,amexcard',
        value_a: orderData.orderId,
        value_b: orderData.userId,
        value_c: orderData.vendorId,
      };

      const paymentSession = await sslcommerz.init(data);
      return {
        success: true,
        paymentUrl: paymentSession.GatewayPageURL,
        sessionKey: paymentSession.sessionkey
      };
    } catch (error) {
      logger.error(`SSLCommerz init error: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  },

  validatePayment: async (validationData) => {
    try {
      const validation = await sslcommerz.validate(validationData);
      return {
        success: true,
        data: validation
      };
    } catch (error) {
      logger.error(`SSLCommerz validation error: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  },

  transactionQuery: async (transactionId) => {
    try {
      const result = await sslcommerz.transactionQueryByTransactionId(transactionId);
      return {
        success: true,
        data: result
      };
    } catch (error) {
      logger.error(`SSLCommerz transaction query error: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  },

  initiateRefund: async (refundData) => {
    try {
      const refund = await sslcommerz.initiateRefund(refundData);
      return {
        success: true,
        data: refund
      };
    } catch (error) {
      logger.error(`SSLCommerz refund error: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }
};

module.exports = sslcommerzConfig;