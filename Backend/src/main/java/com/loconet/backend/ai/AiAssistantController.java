package com.loconet.backend.ai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * /api/ai/** requires a valid JWT (covered by anyRequest().authenticated() in SecurityConfig).
 * Every endpoint answers HTTP 200; failures are reported via "fallback": true.
 */
@RestController
@RequestMapping("/api/ai")
public class AiAssistantController {

    private static final Logger log = LoggerFactory.getLogger(AiAssistantController.class);

    public record AssistantRequest(String message, String userName) {}
    public record AssistantResponse(String reply, boolean fallback) {}

    public record PolishRequest(String text, String type) {}
    public record PolishResponse(String polished, boolean fallback) {}

    public record IcebreakerRequest(String context) {}
    public record IcebreakerResponse(List<String> suggestions, boolean fallback) {}

    private final GeminiAiService ai;

    public AiAssistantController(GeminiAiService ai) {
        this.ai = ai;
    }

    @PostMapping("/assistant")
    public ResponseEntity<AssistantResponse> assistant(@RequestBody(required = false) AssistantRequest req) {
        try {
            GeminiAiService.TextResult r = ai.assistant(
                    req == null ? null : req.message(),
                    req == null ? null : req.userName()
            );
            return ResponseEntity.ok(new AssistantResponse(r.text(), r.fallback()));
        } catch (Exception e) {
            log.warn("assistant failed: {}", e.getClass().getSimpleName());
            return ResponseEntity.ok(new AssistantResponse(
                    "I can help with Shouts, Rooms, Random Match, Chat, calls and Blocking. Please try again in a moment.", true));
        }
    }

    @PostMapping("/polish")
    public ResponseEntity<PolishResponse> polish(@RequestBody(required = false) PolishRequest req) {
        try {
            GeminiAiService.TextResult r = ai.polish(req == null ? null : req.text(), req == null ? null : req.type());
            return ResponseEntity.ok(new PolishResponse(r.text(), r.fallback()));
        } catch (Exception e) {
            log.warn("polish failed: {}", e.getClass().getSimpleName());
            String original = (req == null || req.text() == null) ? "" : req.text().trim();
            return ResponseEntity.ok(new PolishResponse(original, true));
        }
    }

    @PostMapping("/icebreaker")
    public ResponseEntity<IcebreakerResponse> icebreaker(@RequestBody(required = false) IcebreakerRequest req) {
        try {
            GeminiAiService.ListResult r = ai.icebreaker(req == null ? null : req.context());
            return ResponseEntity.ok(new IcebreakerResponse(r.items(), r.fallback()));
        } catch (Exception e) {
            log.warn("icebreaker failed: {}", e.getClass().getSimpleName());
            return ResponseEntity.ok(new IcebreakerResponse(
                    List.of("Hey! What's the best thing happening around you today?", "Hi! What brought you onto LocoNet?"), true));
        }
    }
}