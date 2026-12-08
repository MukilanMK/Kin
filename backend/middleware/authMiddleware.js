import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const authMiddleware = async (req, res, next) => {
  const token = req.header('Authorization')?.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      message: 'Access denied. No token provided.',
      code: 'INVALID_TOKEN',
    });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return res.status(500).json({ message: 'Server configuration error.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, secret);
  } catch {
    return res.status(401).json({
      message: 'Invalid or expired token.',
      code: 'INVALID_TOKEN',
    });
  }

  try {
    const user = await User.findById(decoded._id).select('_id').lean();
    if (!user) {
      return res.status(401).json({
        message: 'Session expired. Please log in again.',
        code: 'USER_NOT_FOUND',
      });
    }
    req.user = decoded;
    return next();
  } catch (err) {
    return next(err);
  }
};

export default authMiddleware;
