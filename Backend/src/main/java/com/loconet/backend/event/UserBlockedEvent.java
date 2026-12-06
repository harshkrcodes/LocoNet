package com.loconet.backend.event;

import java.util.UUID;

/** Published by UserService after a block is stored; lets random match / calls react without a circular dependency. */
public record UserBlockedEvent(UUID blockerId, UUID blockedId) {
}
