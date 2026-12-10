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
    private static final Pattern EDGE_PUNCT =
            Pattern.compile("^[^\\p{L}\\p{Nd}]+|[^\\p{L}\\p{Nd}]+$");
    private static final Pattern INLINE_BANG =
            Pattern.compile("(?<=\\p{L})!(?=\\p{L})");
    private static final Pattern INLINE_PLUS =
            Pattern.compile("(?<=\\p{L})\\+(?=\\p{L})");
    // Catches censored words like "mo*****f*****", "f***", "b***h", "c***iya"
    private static final Pattern STAR_CENSORED_SLUR =
            Pattern.compile("(?i)(?<!\\p{L})(?=\\p{L}*\\*{2,})[\\p{L}*]{3,}(?!\\p{L})");
    private static final Pattern MULTI_CHAR_2 =
            Pattern.compile("(.)\\1{2,}");
    private static final Pattern MULTI_CHAR_1 =
            Pattern.compile("(.)\\1+");
    private static final Pattern WHITESPACE_SPLIT =
            Pattern.compile("\\s+");
    private static final Pattern WORD_SPLIT =
            Pattern.compile("[^\\p{L}\\p{Nd}]+");

    // Checked against both normalized tokens AND full compact text (catches "f u c k", "c.h.u.t.i.y.a", "m@d@rch0d")
    private static final Set<String> BANNED_ROOTS = new HashSet<>(Arrays.asList(
            // English profanity / cuss / slurs / taboo
            "fuck", "fucker", "fucking", "fucked", "fuckoff", "motherfucker", "mofo",
            "shit", "shitty", "bullshit", "dipshit", "horseshit", "shyt", "shithead",
            "bitch", "bitches", "bitchy", "biatch", "sonofabitch",
            "asshole", "arsehole", "asshat", "dumbass", "jackass", "smartass", "fatass",
            "bastard", "slut", "slutty", "whore", "skank", "scumbag", "dickhead", "cocksucker",
            "pussy", "cunt", "wanker", "tosser", "bollocks", "douchebag", "douche",
            "blowjob", "handjob", "rimjob", "jerkoff", "jackoff", "sendnudes", "nudes",
            "retard", "retarded", "spastic", "faggot", "tranny",
            "nigger", "nigga", "wetback",
            "rapist", "molest", "molester", "pedophile", "incest", "nazi",

            // Hindi / Hinglish (Romanized) cuss / abuse / taboo
            "madarchod", "madarchodd", "madarchd", "maderchod", "madharchod", "madrchod",
            "behenchod", "bhenchod", "behanchod", "bhenchodd", "bhenchd", "bhnchod",
            "bhosdike", "bhosadike", "bhosdi", "bhosda", "bhosdiwala", "bhosdiwale", "bhosdiwali",
            "chutiya", "chutiye", "chuthiya", "chutiyapa", "chutiyaapa", "chootiya", "chutia", "chutmarike",
            "gaand", "gaandu", "gandu", "gandfat", "gandmara", "gaandmara", "gandmasti", "gandphat",
            "lauda", "lawda", "lavda", "lavde", "lawde", "laude", "lodu", "laudu", "lundbaaz",
            "bhadwa", "bhadwe", "bhadva", "bhadve", "bhadwi",
            "bakchod", "bakchodi", "chodu", "chudai", "chudwa", "chudwana", "chodna",
            "jhantu", "jhatu", "jhaant", "jhant",
            "randwa", "randikhana", "chinaal", "chinal",
            "harami", "haramzada", "haramzadi", "haramkhor", "haramzaada",
            "kamina", "kameena", "kamine", "kaminey", "kamini",
            "kutta", "kutti", "kutte", "kutiya", "suwar",
            "hijra", "chakka", "chhakka", "napunsak",
            "tatti", "tatte", "tatta", "potty",
            "tharki", "hawasi", "chuchi", "boobs", "nipple",
            "maakichut", "makichut", "terimaaki", "teribehenki", "behenkelode", "behenkelaude", "maakelode",

            // Hindi (Devanagari) common cuss / abuse / taboo
            "मादरचोद", "मदरचोद", "बहनचोद", "भेनचोद", "भोसड़ीके", "भोसडीके", "भोसड़ी", "भोसड़ा",
            "चूतिया", "चूतिये", "चूत", "गांड", "गांडू", "लंड", "लौड़ा", "लौड़े", "लोड़े",
            "भड़वा", "भड़वे", "बकचोद", "बकचोदी", "झांटू", "झाटू", "चोदू", "चुदाई",
            "रंडी", "रांड", "छिनाल", "कमीना", "कमीने", "हरामी", "हरामखोर", "हरामजादा", "हरामजादी",
            "कुत्ता", "कुत्ती", "कुत्ते", "सुअर", "हिजड़ा", "छक्का", "टट्टी", "ठरकी"
    ));

    // Checked at word/token level only (prevents false positives like "mutual", "mute", "salary", "branding", "chutney", "Gandhi", "classic")
    private static final Set<String> EXACT_TOKEN_BANNED = new HashSet<>(Arrays.asList(
            // English short/ambiguous tokens
            "fck", "fuk", "fuq", "fack", "phuk", "phuck", "mf", "wtf", "stfu",
            "ass", "arse", "hoe", "thot", "cock", "dick", "prick", "twat",
            "fag", "dyke", "chink", "spic", "kike", "kkk",
            "rape", "pedo", "porn", "horny", "boob", "tits", "tit", "anal", "piss", "crap",

            // Hindi / Hinglish short/ambiguous tokens
            "mc", "bc", "bsdk", "bkl", "mkc", "mkl", "tmc", "tmkc", "bkm", "mcb", "pkmkb",
            "chut", "choot", "gand", "lund", "loda", "lode", "chod", "chud",
            "randi", "raand", "dalla", "dalal",
            "saala", "sala", "saale", "saali", "sali",
            "suar", "ullu", "mut", "moot", "behenke"
    ));

    private static final List<String> SAFE_SUBSTRING_ALLOWLIST = Arrays.asList(
            "scunthorpe", "glass", "class", "bass", "pass", "grass", "mass", "assess", "asset",
            "assignment", "assistant", "classic", "compass", "harass", "embarrass", "cockpit",
            "peacock", "hancock", "dickens", "analytical", "analysis", "therapist", "grape",
            "scrap", "scrape", "drape", "trapeze", "canvass", "amass", "bypass", "trespass",
            "count", "account", "discount", "document", "mishit", "laudable",
            "branding", "branded", "brandish", "grandiose",
            "mutual", "mute", "muted", "commute", "salary", "masala", "salad", "chutney", "parachute",
            "gandhi", "propaganda", "uganda", "blunder", "plunder", "torpedo",
            "mumbai", "bhopal", "kanpur", "nagpur", "udaipur"
    );

    public String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String s = applyLeetspeak(raw);
        String compact = NON_ALNUM_KEEP_DEVANAGARI.matcher(s).replaceAll("");
        return MULTI_CHAR_2.matcher(compact).replaceAll("$1$1");
    }

    private String applyLeetspeak(String raw) {
        String s = Normalizer.normalize(raw, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT);

        s = INLINE_BANG.matcher(s).replaceAll("i");
        s = INLINE_PLUS.matcher(s).replaceAll("t");

        s = s.replace('@', 'a')
                .replace('$', 's')
                .replace('3', 'e')
                .replace('1', 'i')
                .replace('0', 'o')
                .replace('7', 't')
                .replace('5', 's');

        return s.replace("ph", "f");
    }

    public boolean containsProfanity(String raw) {
        if (raw == null || raw.isBlank()) {
            return false;
        }

        String cleaned = Normalizer.normalize(raw, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT);

        if (STAR_CENSORED_SLUR.matcher(cleaned).find()) {
            return true;
        }

        // Mask known safe words before scanning so they never trigger false positives
        for (String safeWord : SAFE_SUBSTRING_ALLOWLIST) {
            if (cleaned.contains(safeWord)) {
                cleaned = cleaned.replace(safeWord, " ");
            }
        }

        if (cleaned.isBlank()) {
            return false;
        }

        // 1. Whitespace-word check (catches obfuscated short slurs like "f*ck", "b.s.d.k.", "m_c", "bcccc")
        for (String wsWord : WHITESPACE_SPLIT.split(cleaned.trim())) {
            String stripped = EDGE_PUNCT.matcher(wsWord).replaceAll("");
            if (stripped.isEmpty()) continue;

            String normWord = NON_ALNUM_KEEP_DEVANAGARI.matcher(applyLeetspeak(stripped)).replaceAll("");
            if (normWord.isEmpty()) continue;

            String collapsed2 = MULTI_CHAR_2.matcher(normWord).replaceAll("$1$1");
            String collapsed1 = MULTI_CHAR_1.matcher(normWord).replaceAll("$1");

            if (EXACT_TOKEN_BANNED.contains(normWord)
                    || EXACT_TOKEN_BANNED.contains(collapsed2)
                    || EXACT_TOKEN_BANNED.contains(collapsed1)
                    || BANNED_ROOTS.contains(collapsed2)
                    || BANNED_ROOTS.contains(collapsed1)) {
                return true;
            }
        }

        // 2. Punctuation-split token check (catches "hello/mc", "user_bc")
        for (String token : WORD_SPLIT.split(cleaned)) {
            if (token.isEmpty()) continue;
            String normToken = NON_ALNUM_KEEP_DEVANAGARI.matcher(applyLeetspeak(token)).replaceAll("");
            if (normToken.isEmpty()) continue;

            String collapsed2 = MULTI_CHAR_2.matcher(normToken).replaceAll("$1$1");
            String collapsed1 = MULTI_CHAR_1.matcher(normToken).replaceAll("$1");

            if (EXACT_TOKEN_BANNED.contains(normToken)
                    || EXACT_TOKEN_BANNED.contains(collapsed2)
                    || EXACT_TOKEN_BANNED.contains(collapsed1)) {
                return true;
            }
        }

        // 3. Compact full-string substring check (catches spaced-out slurs like "f u c k", "c h u t i y a")
        String compact = normalize(cleaned);
        String compactSingle = MULTI_CHAR_1.matcher(compact).replaceAll("$1");
        for (String root : BANNED_ROOTS) {
            if (compact.contains(root) || compactSingle.contains(root)) {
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