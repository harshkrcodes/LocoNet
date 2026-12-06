package com.loconet.backend.exception;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

/** HIGHEST_PRECEDENCE so it wins over any broader IllegalArgumentException handler you already have. */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ProfanityExceptionHandler {

    @ExceptionHandler(ProfanityException.class)
    public ResponseEntity<Map<String, String>> handle(ProfanityException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of(
                "error", "PROFANITY_DETECTED",
                "message", ex.getMessage()));
    }
}
