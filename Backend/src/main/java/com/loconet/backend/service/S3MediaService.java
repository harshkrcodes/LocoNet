package com.loconet.backend.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class S3MediaService {

    private static final Set<String> ALLOWED_TYPES = Set.of("image/jpeg", "image/png", "image/webp");

    private final String bucket;
    private final Duration uploadTtl;
    private final Duration viewTtl;
    private final S3Presigner presigner;

    public S3MediaService(
            @Value("${aws.s3.bucket}") String bucket,
            @Value("${aws.s3.region}") String region,
            @Value("${aws.s3.presign-upload-minutes:5}") long uploadMin,
            @Value("${aws.s3.presign-view-minutes:15}") long viewMin) {
        this.bucket = bucket;
        this.uploadTtl = Duration.ofMinutes(uploadMin);
        this.viewTtl = Duration.ofMinutes(viewMin);
        this.presigner = S3Presigner.builder().region(Region.of(region)).build();
    }

    public Map<String, String> createUploadUrl(UUID userId, String folder, String contentType) {
        if (!ALLOWED_TYPES.contains(contentType)) {
            throw new IllegalArgumentException("Unsupported media type");
        }
        String ext = contentType.substring(contentType.indexOf('/') + 1);
        String key = "loconet/" + folder + "/" + userId + "/" + UUID.randomUUID() + "." + ext;

        PutObjectRequest putReq = PutObjectRequest.builder()
                .bucket(bucket)
                .key(key)
                .contentType(contentType)
                .build();

        PutObjectPresignRequest presignReq = PutObjectPresignRequest.builder()
                .signatureDuration(uploadTtl)
                .putObjectRequest(putReq)
                .build();

        String url = presigner.presignPutObject(presignReq).url().toString();
        return Map.of("key", key, "uploadUrl", url);
    }

    public String createViewUrl(String key) {
        GetObjectRequest getReq = GetObjectRequest.builder().bucket(bucket).key(key).build();
        GetObjectPresignRequest presignReq = GetObjectPresignRequest.builder()
                .signatureDuration(viewTtl)
                .getObjectRequest(getReq)
                .build();
        return presigner.presignGetObject(presignReq).url().toString();
    }
}