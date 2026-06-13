const { createClient } = require('redis');
const config = require('../config');

const redisClient = createClient({
  url: config.redis.url,
});

redisClient.on('error', (err) => {
  console.error('Redis client error:', err);
});

redisClient.on('connect', () => {
  console.log('Redis connected');
});

async function connectRedis() {
  await redisClient.connect();
}

module.exports = { redis: redisClient, connectRedis };
