const jwt = require('jsonwebtoken');

/**
 * Optional Authentication Middleware
 * If a valid Bearer JWT is provided, attaches decoded user to req.user.
 * If no token or invalid/expired token, leaves req.user = null without throwing 401.
 */
function optionalAuthMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = authHeader.split(' ')[1];
  if (!token || token === 'null' || token === 'undefined') {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || '3adela_super_secret_jwt_key_2026_cloud_aast'
    );
    req.user = decoded;
  } catch (error) {
    req.user = null;
  }
  next();
}

module.exports = optionalAuthMiddleware;

