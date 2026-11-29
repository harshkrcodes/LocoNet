package com.loconet.backend.controller;

import com.loconet.backend.dto.RandomChatDTO;
import com.loconet.backend.security.StompPrincipalResolver;
import com.loconet.backend.service.RandomMatchService;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.stereotype.Controller;

import java.security.Principal;

/**
 * STOMP entry points for Omegle-style random matching.
 * Events arrive on /user/queue/random, chat lines on /user/queue/random-chat,
 * rejections on /user/queue/errors.
 */
@Controller
public class RandomMatchController {

    private final RandomMatchService randomMatchService;

    public RandomMatchController(RandomMatchService randomMatchService) {
        this.randomMatchService = randomMatchService;
    }

    @MessageMapping("/random.join")
    public void join(Principal principal) {
        randomMatchService.join(StompPrincipalResolver.resolveUserId(principal));
    }

    @MessageMapping("/random.next")
    public void next(Principal principal) {
        randomMatchService.next(StompPrincipalResolver.resolveUserId(principal));
    }

    @MessageMapping("/random.leave")
    public void leave(Principal principal) {
        randomMatchService.leave(StompPrincipalResolver.resolveUserId(principal));
    }

    /** Quick text chat inside a random match — relayed only, never persisted. */
    @MessageMapping("/random.chat")
    public void chat(RandomChatDTO incoming, Principal principal) {
        randomMatchService.relayChat(
                StompPrincipalResolver.resolveUserId(principal),
                incoming == null ? null : incoming.getContent());
    }

    @MessageExceptionHandler(IllegalArgumentException.class)
    @SendToUser("/queue/errors")
    public String handleRandomError(IllegalArgumentException ex) {
        return ex.getMessage();
    }
}
