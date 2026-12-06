package com.loconet.backend.controller;

import com.loconet.backend.dto.InboxProjection;
import com.loconet.backend.repository.ChatMessageRepository;
import com.loconet.backend.security.StompPrincipalResolver;
import com.loconet.backend.service.ChatService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

import java.security.Principal;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
public class InboxController {

    private final ChatMessageRepository chatMessageRepository;
    private final ChatService chatService;
    private final ObjectMapper objectMapper;

    public InboxController(ChatMessageRepository chatMessageRepository,
                           ChatService chatService,
                           ObjectMapper objectMapper) {
        this.chatMessageRepository = chatMessageRepository;
        this.chatService = chatService;
        this.objectMapper = objectMapper;
    }

    /**
     * Conversations the caller deleted are left out until a new message revives them. Rows are converted
     * with the application's own ObjectMapper, so the JSON is exactly what the projection serialised to before.
     */
    @GetMapping("/api/inbox")
    @SuppressWarnings("unchecked")
    public ResponseEntity<List<Map<String, Object>>> getInbox(Principal principal) {
        UUID currentUserId = StompPrincipalResolver.resolveUserId(principal);
        Set<String> hidden = chatService.getHiddenPartnerIds(currentUserId);

        List<InboxProjection> inboxList = chatMessageRepository.getUserInbox(currentUserId);
        List<Map<String, Object>> visible = inboxList.stream()
                .map(row -> (Map<String, Object>) objectMapper.convertValue(row, Map.class))
                .filter(row -> !hidden.contains(String.valueOf(row.get("userId")).toLowerCase(Locale.ROOT)))
                .toList();

        return ResponseEntity.ok(visible);
    }
}
