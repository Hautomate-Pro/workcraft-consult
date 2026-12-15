import { v2 as cloudinary } from "cloudinary";
import { env } from "../config/env";

export type CloudinaryResourceType = "image" | "raw";

function getCloudinary() {
  if (
    !env.CLOUDINARY_CLOUD_NAME ||
    !env.CLOUDINARY_API_KEY ||
    !env.CLOUDINARY_API_SECRET
  ) {
    throw new Error("Course file storage is not configured. Set the Cloudinary environment variables.");
  }
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return {
    sdk: cloudinary,
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
  };
}

export function isCourseFileStorageConfigured() {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME &&
      env.CLOUDINARY_API_KEY &&
      env.CLOUDINARY_API_SECRET
  );
}

export function createCourseFileUploadSignature(
  publicId: string,
  resourceType: CloudinaryResourceType
) {
  const { sdk, cloudName, apiKey, apiSecret } = getCloudinary();
  const timestamp = Math.floor(Date.now() / 1000);
  const uploadType = "authenticated";
  const params = {
    overwrite: false,
    public_id: publicId,
    timestamp,
    type: uploadType,
  };
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
    uploadFields: {
      api_key: apiKey,
      overwrite: "false",
      public_id: publicId,
      signature: sdk.utils.api_sign_request(params, apiSecret),
      timestamp: String(timestamp),
      type: uploadType,
    },
  };
}

export async function inspectCourseFile(
  publicId: string,
  resourceType: CloudinaryResourceType
) {
  const { sdk } = getCloudinary();
  return sdk.api.resource(publicId, {
    resource_type: resourceType,
    type: "authenticated",
  });
}

export async function deleteCourseFile(
  publicId: string,
  resourceType: CloudinaryResourceType
) {
  const { sdk } = getCloudinary();
  return sdk.uploader.destroy(publicId, {
    resource_type: resourceType,
    type: "authenticated",
    invalidate: true,
  });
}

export function createCourseFileDownloadUrl(
  publicId: string,
  resourceType: CloudinaryResourceType,
  fileName: string,
  attachment = true
) {
  const { sdk } = getCloudinary();
  const extension = fileName.slice(fileName.lastIndexOf(".") + 1);
  if (!extension) {
    throw new Error("Course file is missing its format extension.");
  }
  return sdk.utils.private_download_url(publicId, extension.toLowerCase(), {
    resource_type: resourceType,
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + 5 * 60,
    attachment,
  });
}
