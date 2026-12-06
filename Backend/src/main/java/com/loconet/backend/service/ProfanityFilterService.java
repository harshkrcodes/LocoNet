package com.loconet.backend.service;

import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

@Service
public class ProfanityFilterService {

    public static final String MESSAGE_BLOCKED =
            "Message contains inappropriate or abusive language.";

    private static final Pattern NON_ALNUM_KEEP_DEVANAGARI =
            Pattern.compile("[^\\p{L}\\p{Nd}]+");
    private static final Pattern MULTI_CHAR =
            Pattern.compile("(.)\\1{2,}");
    private static final Pattern WORD_SPLIT =
            Pattern.compile("[^\\p{L}\\p{Nd}]+");

    private static final Set<String> BANNED_ROOTS = new HashSet<>(Arrays.asList(
            // English profanity / cuss / slurs / taboo
            "fuck", "fucker", "fucking", "fucked", "fck", "fuk", "fuq", "phuck", "phuk",
            "shit", "shitty", "bullshit", "dipshit", "shyt",
            "bitch", "bitches", "bitchy", "biatch",
            "asshole", "arsehole", "asshat", "dumbass", "jackass", "smartass",
            "bastard", "slut", "whore", "hoe", "skank", "thot",
            "dick", "cock", "pussy", "cunt", "twat", "wanker", "tosser", "prick", "bollocks",
            "retard", "retarded", "spastic", "fag", "faggot", "dyke", "tranny",
            "nigger", "nigga", "chink", "spic", "kike", "wetback",
            "rape", "rapist", "molest", "pedophile", "pedo", "incest", "nazi", "kkk",

            // Hindi / Hinglish (Romanized) cuss / abuse / taboo
            "madarchod", "madarchd", "maderchod", "madharchod", "mc", "bc",
            "behenchod", "bhenchod", "behanchod", "bhenchd", "bhosdike", "bhosdi", "bhosda", "bsdk",
            "chutiya", "chutiye", "chuthiya", "chut", "choot", "chutmarike",
            "gaand", "gand", "gaandu", "gandu", "gandfat", "gandmara", "gandmasti",
            "lund", "lawda", "lauda", "loda", "lavda",
            "randi", "raand", "randwa", "kamina", "kamine", "harami", "haramzada", "haramzadi",
            "kutta", "kutti", "kutte", "suwar", "suar", "ullu", "hijra", "chakka", "chhakka",
            "tatti", "potty", "mut", "moot", "saala", "sala", "kutiya",

            // Hindi (Devanagari) common cuss / abuse / taboo
            "मादरचोद", "मदरचोद", "बहनचोद", "भोसड़ीके", "भोसडीके", "भोसड़ी", "चूतिया", "चूत", "गांड", "गांडू",
            "लंड", "लौड़ा", "रंडी", "रांड", "कमीना", "हरामी", "कुत्ता", "कुत्ती", "सुअर", "हरामजादा", "हिजड़ा"
    ));

    private static final Set<String> EXACT_TOKEN_BANNED = new HashSet<>(Arrays.asList(
            "mc", "bc", "bsdk", "fck", "fuk", "fuq", "hoe", "thot", "cock", "dick", "prick", "twat", "ass", "arse"
    ));

    private static final List<String> SAFE_SUBSTRING_ALLOWLIST = Arrays.asList(
            "scunthorpe", "glass", "class", "bass", "pass", "grass", "mass", "assess", "asset",
            "assignment", "assistant", "classic", "compass", "harass", "embarrass", "cockpit",
            "peacock", "hancock", "dickens", "analytical", "analysis", "therapist", "grape",
            "scrap", "canvass", "amass", "bypass", "trespass", "count", "account", "discount",
            "document", "mumbai", "bhopal", "kanpur", "nagpur", "udaipur"
    );

    public String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String s = Normalizer.normalize(raw, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT);

        s = s.replace('@', 'a')
                .replace('$', 's')
                .replace('3', 'e')
                .replace('1', 'i')
                .replace('!', 'i')
                .replace('0', 'o')
                .replace('7', 't')
                .replace('5', 's')
                .replace('+', 't');

        s = s.replace("ph", "f");

        String compact = NON_ALNUM_KEEP_DEVANAGARI.matcher(s).replaceAll("");
        return MULTI_CHAR.matcher(compact).replaceAll("$1$1");
    }

    public boolean containsProfanity(String raw) {
        if (raw == null || raw.isBlank()) {
            return false;
        }

        String lowerRaw = Normalizer.normalize(raw, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT);

        for (String safeWord : SAFE_SUBSTRING_ALLOWLIST) {
            if (lowerRaw.contains(safeWord)) {
                String masked = lowerRaw.replace(safeWord, " ");
                if (containsProfanity(masked)) {
                    return true;
                }
                return false;
            }
        }

        String[] tokens = WORD_SPLIT.split(lowerRaw);
        for (String token : tokens) {
            if (token.isEmpty()) continue;
            String collapsedToken = MULTI_CHAR.matcher(token).replaceAll("$1$1");
            if (EXACT_TOKEN_BANNED.contains(token) || EXACT_TOKEN_BANNED.contains(collapsedToken)) {
                return true;
            }
        }

        String compact = normalize(raw);
        for (String root : BANNED_ROOTS) {
            if (root.length() <= 4 && EXACT_TOKEN_BANNED.contains(root)) {
                continue;
            }
            if (compact.contains(root)) {
                return true;
            }
        }

        return false;
    }

    public void assertClean(String text) {
        if (containsProfanity(text)) {
            throw new IllegalArgumentException(MESSAGE_BLOCKED);
        }
    }

    public void assertClean(String text, String fieldName) {
        if (containsProfanity(text)) {
            throw new IllegalArgumentException(fieldName + " contains inappropriate language.");
        }
    }

    public void assertEmailClean(String email) {
        if (email != null && containsProfanity(email)) {
            throw new IllegalArgumentException("Email contains inappropriate language.");
        }
    }

    public boolean isValidUsername(String username) {
        if (username == null) return false;
        String trimmed = username.trim();
        if (trimmed.length() < 2 || trimmed.length() > 50) return false;
        return !containsProfanity(trimmed);
    }

    public String maskProfanity(String raw) {
        if (raw == null || raw.isBlank()) {
            return raw;
        }
        String[] words = raw.split("(?<=\\s)|(?=\\s)");
        StringBuilder out = new StringBuilder();
        for (String w : words) {
            if (w.isBlank()) {
                out.append(w);
            } else if (containsProfanity(w)) {
                int len = Math.max(3, w.trim().length());
                out.append("*".repeat(len));
            } else {
                out.append(w);
            }
        }
        return out.toString();
    }
}