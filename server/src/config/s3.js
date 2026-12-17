const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

dotenv.config();

const region = process.env.AWS_REGION || 'eu-north-1';
const bucket = process.env.AWS_S3_BUCKET_NAME || process.env.AWS_BUCKET_NAME || '3adela-platform-462703782761';

const hasExplicitCredentials =
  process.env.AWS_ACCESS_KEY_ID &&
  process.env.AWS_ACCESS_KEY_ID !== 'test_key' &&
  process.env.AWS_SECRET_ACCESS_KEY &&
  process.env.AWS_SECRET_ACCESS_KEY !== 'test_secret';

// Initialize S3Client using explicit IAM credentials if provided,
// or fallback to EC2 IAM Instance Profile / default credential chain in production
let s3Client = null;
if (hasExplicitCredentials) {
  s3Client = new S3Client({
    region,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
} else if (process.env.NODE_ENV === 'production' || process.env.AWS_S3_BUCKET_NAME || process.env.AWS_BUCKET_NAME) {
  s3Client = new S3Client({ region });
}

/**
 * Upload a profile image / avatar asset to private Amazon S3 and return its CloudFront (WAF) URL
 */
async function uploadAsset(fileBuffer, fileName, mimeType) {
  const targetBucket = process.env.AWS_S3_BUCKET_NAME || process.env.AWS_BUCKET_NAME || bucket;
  const targetRegion = process.env.AWS_REGION || region;
  const cloudfrontBase = (process.env.CLOUDFRONT_URL || '').replace(/\/+$/, '');
  const safeFileName = (fileName || 'avatar.png').replace(/[^a-zA-Z0-9._-]/g, '_');
  const timestamp = Date.now();
  const s3Key = `avatars/${timestamp}_${safeFileName}`;

  if (s3Client) {
    try {
      const command = new PutObjectCommand({
        Bucket: targetBucket,
        Key: s3Key,
        Body: fileBuffer,
        ContentType: mimeType || 'image/png',
      });
      await s3Client.send(command);
      const publicUrl = cloudfrontBase
        ? `${cloudfrontBase}/${s3Key}`
        : `https://${targetBucket}.s3.${targetRegion}.amazonaws.com/${s3Key}`;
      console.log(`[AWS S3 + CloudFront] Uploaded profile avatar successfully: ${publicUrl}`);
      return publicUrl;
    } catch (err) {
      console.error('[AWS S3 Error] Failed to upload to S3, falling back to local:', err.message);
    }
  }

  // Local fallback storage
  const uploadsDir = path.join(__dirname, '../../uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const localFileName = `${timestamp}_${safeFileName}`;
  const localFilePath = path.join(uploadsDir, localFileName);
  fs.writeFileSync(localFilePath, fileBuffer);
  return `/uploads/${localFileName}`;
}

module.exports = {
  s3Client,
  uploadAsset,
};


