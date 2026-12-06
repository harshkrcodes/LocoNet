package com.loconet.backend.exception;

/**
 * Extends IllegalArgumentException on purpose: the existing STOMP @MessageExceptionHandler methods
 * already catch IllegalArgumentException and push the text to /user/queue/errors, while
 * {@link ProfanityExceptionHandler} turns the same exception into an HTTP 400 for REST calls.
 */
public class ProfanityException extends IllegalArgumentException {

    public ProfanityException(String message) {
        super(message);
    }
}
