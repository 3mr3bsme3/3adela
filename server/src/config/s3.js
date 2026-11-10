const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

dotenv.config();

const hasAwsCredentials = process.env.AWS_ACCESS_KEY_ID && 
                          process.env.AWS_ACCESS_KEY_ID !== 'test_key' &&
                          process.env.AWS_SECRET_ACCESS_KEY &&
                          process.env.AWS_SECRET_ACCESS_KEY !== 'test_secret';

let s3Client = null;
if (hasAwsCredentials) {
  s3Client = new S3Client({
    region: process.env.AWS_REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    }
  });
}

/**
 * Upload an avatar/asset to AWS S3, with fallback to local uploads folder
 */
async function uploadAsset(fileBuffer, fileName, mimeType) {
  const bucket = process.env.AWS_S3_BUCKET_NAME || '3adela-assets-storage';
  
  if (s3Client) {
    try {
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: `avatars/${Date.now()}_${fileName}`,
        Body: fileBuffer,
        ContentType: mimeType,
      });
      await s3Client.send(command);
      return `https://${bucket}.s3.${process.env.AWS_REGION || 'us-east-1'}.amazonaws.com/avatars/${Date.now()}_${fileName}`;
    } catch (err) {
      console.error('[AWS S3 Error] Failed to upload to S3, falling back to local:', err.message);
    }
  }

  // Local fallback storage
  const uploadsDir = path.join(__dirname, '../../uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const localFileName = `${Date.now()}_${fileName}`;
  const localFilePath = path.join(uploadsDir, localFileName);
  fs.writeFileSync(localFilePath, fileBuffer);
  return `/uploads/${localFileName}`;
}

module.exports = {
  s3Client,
  uploadAsset
};

