package com.loconet.backend.service;

import com.loconet.backend.exception.ProfanityException;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Central abuse filter (English + Hindi/Hinglish + Devanagari).
 *
 * Matching tiers, applied to leet/diacritic/zero-width-normalised text:
 *  1. SUBSTRING - long, unambiguous terms searched in the "squashed" text (separators removed),
 *                 so "f.u.c.k" and "madar chod" are caught.
 *  2. WORD      - terms that must be a whole token (optionally with a small suffix), which avoids
 *                 Scunthorpe-style false positives ("class", "bass", "Lund" inside "blunder").
 *  3. EXACT     - very short abbreviations (bc, mc, bkl...) matched only as a standalone token.
 *  4. PHRASE    - multi-word abuse ("teri maa ki ...").
 *  5. DEVANAGARI- Hindi script terms with script-aware boundaries.
 */
@Service
public class ProfanityFilterService {

    public static final String MESSAGE_BLOCKED =
            "Your message was blocked because it appears to contain abusive language.";

    private static final int MAX_SCAN_CHARS = 2000;

    private static final List<String> SUBSTRING_TERMS = List.of(
            "fuck", "phuck", "motherfuck", "bitch", "bullshit", "asshole", "arsehole", "dickhead", "cocksucker",
            "jackass", "dumbass", "nigger", "faggot",
            "madarchod", "maderchod", "madrchod", "madharchod", "mdrchod", "bhenchod", "behenchod", "benchod",
            "bhaenchod", "bhosdike", "bhosdika", "bhosdi", "bhosda", "bhosad", "bhosri",
            "chutiya", "chutiye", "chutia", "chootiya", "chootiye", "chuttiya",
            "haramzada", "haramzade", "haramzadi", "haramkhor", "randwa", "randibaaz"
    );

    /** Matched as a whole token; a small set of suffixes (plural, -y, -ing...) is tolerated. */
    private static final List<String> WORD_TERMS = List.of(
            "fuk", "fck", "fuq", "phuk", "nigga", "shit", "cunt", "whore", "slut", "dick", "pussy", "twat", "wanker",
            "bollocks", "douche", "douchebag", "prick", "bastard", "retard", "ass", "arse", "fag", "tits",
            "jerkoff", "jackoff",
            "randi", "raand", "harami", "kamina", "kamine", "kameena", "kameene", "kanjar", "kanjri",
            "gandu", "gaandu", "gandoo", "bhadwa", "bhadwe", "bhadva", "bhadve", "kutiya", "kuttiya", "chodu"
    );

    /** Short or common-looking terms: standalone token only, no suffix (keeps "ganda", "chutney", "lunch" safe). */
    private static final List<String> EXACT_TERMS = List.of(
            "bc", "mc", "bkl", "bsdk", "mkc", "bkc", "mkb", "stfu",
            "gand", "gaand", "chut", "choot", "lund", "loda", "lauda", "lawda", "lavda", "lodu",
            "jhatu", "jhaatu", "chinal", "chinaal"
    );

    private static final List<String> PHRASES = List.of(
            "teri (?:maa|ma|mummy|behen|bahen|bhen) (?:ki|ka|ko)",
            "maa ki chut", "ma ki chut", "go fuck", "son of a bitch", "piss off"
    );

    private static final List<String> DEVANAGARI_TERMS = List.of(
            "मादरचोद", "मादरचोदो", "बहनचोद", "भेनचोद", "बेहेनचोद", "भोसडी", "भोसडीके", "भोसड़ीके", "चूतिया", "चुतिया",
            "चूतिये", "चुतिये", "चूत", "रंडी", "रण्डी", "रांड", "हरामी", "हरामज़ादा", "हरामजादा", "हरामखोर",
            "गांडू", "गान्डू", "गांड", "कमीना", "कमीने", "कमीनी", "लंड", "लौडा", "लोडा", "लौड़ा", "झाटू", "कुतिया"
    );

    private static final Pattern ZERO_WIDTH = Pattern.compile("[\\u200B-\\u200D\\u2060\\uFEFF]");
    private static final Pattern LATIN_MARKS = Pattern.compile("(?<=\\p{IsLatin})\\p{M}+");
    private static final Pattern INNER_LEET_PUNCT = Pattern.compile("(?<=[a-z0-9])[!|](?=[a-z0-9])");
    private static final Pattern NON_TOKEN = Pattern.compile("[^a-z0-9*]+");
    private static final Pattern NOT_SQUASH = Pattern.compile("[^a-z0-9*]+");
    private static final Pattern DIGITS = Pattern.compile("[0-9]+");

    private static final String WORD_SUFFIX = "(?:s|z|es|ed|er|ers|ing|in|y|ie|ies|ya|ye|yo|a|e|i|o|u|ty|wa|wala|pan|pana)?";

    private final Pattern substringPattern = Pattern.compile(
            "(?:" + String.join("|", fuzzyAll(SUBSTRING_TERMS)) + ")");
    private final Pattern wordPattern = Pattern.compile(
            "^(?:" + String.join("|", fuzzyAll(WORD_TERMS)) + ")" + WORD_SUFFIX + "$");
    private final Pattern exactPattern = Pattern.compile(
            "^(?:" + String.join("|", fuzzyAll(EXACT_TERMS)) + ")$");
    private final Pattern phrasePattern = Pattern.compile(
            "(?<![a-z0-9])(?:" + String.join("|", PHRASES.stream().map(p -> p.replace(" ", "\\s+")).toList()) + ")(?![a-z0-9])");
    private final Pattern devanagariPattern = Pattern.compile(
            "(?<![\\p{L}\\p{M}])(?:" + String.join("|", DEVANAGARI_TERMS.stream()
                    .map(ProfanityFilterService::stripNukta).map(Pattern::quote).toList()) + ")(?![\\p{L}\\p{M}])");

    // ------------------------------------------------------------------
    // Public API
    // ------------------------------------------------------------------

    /** True when free text (message, shout, bio, name...) contains abusive language. */
    public boolean containsProfanity(String text) {
        if (text == null || text.isBlank()) return false;
        String sample = text.length() > MAX_SCAN_CHARS ? text.substring(0, MAX_SCAN_CHARS) : text;
        return matches(sample);
    }

    /** True when the local-part of an e-mail address (before '@') contains abusive language. */
    public boolean emailLocalPartContainsProfanity(String email) {
        if (email == null || email.isBlank()) return false;
        int at = email.indexOf('@');
        String local = at >= 0 ? email.substring(0, at) : email;
        String separated = local.replaceAll("[._+\\-]+", " ");
        if (matches(separated)) return true;
        // "bc123", "mc_99": retry with digits stripped so numbers can't mask an abbreviation
        String noDigits = DIGITS.matcher(separated).replaceAll(" ");
        return !noDigits.equals(separated) && matches(noDigits);
    }

    /** Throws {@link ProfanityException} (HTTP 400 / STOMP error) with the generic message-blocked text. */
    public void assertClean(String text) {
        if (containsProfanity(text)) throw new ProfanityException(MESSAGE_BLOCKED);
    }

    /** Throws {@link ProfanityException} naming the offending field, e.g. "Full name". */
    public void assertClean(String text, String fieldLabel) {
        if (containsProfanity(text)) {
            throw new ProfanityException(fieldLabel + " contains inappropriate language. Please choose a different one.");
        }
    }

    public void assertEmailClean(String email) {
        if (emailLocalPartContainsProfanity(email)) {
            throw new ProfanityException("Email contains inappropriate language. Please use a different email address.");
        }
    }

    // ------------------------------------------------------------------
    // Matching
    // ------------------------------------------------------------------

    private boolean matches(String raw) {
        // Devanagari is checked on its own normal form (NFC, nukta removed)
        String deva = stripNukta(Normalizer.normalize(raw, Normalizer.Form.NFC).toLowerCase(Locale.ROOT));
        if (devanagariPattern.matcher(deva).find()) return true;

        String t = normalizeLatin(raw);
        if (t.isBlank()) return false;

        if (phrasePattern.matcher(t.replaceAll("[^a-z0-9*]+", " ")).find()) return true;

        for (String token : NON_TOKEN.split(t)) {
            String tok = trimStars(token);
            if (tok.isEmpty()) continue;
            if (exactPattern.matcher(tok).matches() || wordPattern.matcher(tok).matches()) return true;
        }
        String squashed = NOT_SQUASH.matcher(t).replaceAll("");
        return substringPattern.matcher(squashed).find();
    }

    private static String normalizeLatin(String raw) {
        String s = Normalizer.normalize(raw, Normalizer.Form.NFKD);
        s = LATIN_MARKS.matcher(s).replaceAll("");
        s = ZERO_WIDTH.matcher(s).replaceAll("");
        s = s.toLowerCase(Locale.ROOT);
        s = s.replace('@', 'a').replace('$', 's').replace('0', 'o').replace('3', 'e')
                .replace('4', 'a').replace('5', 's').replace('7', 't').replace('+', 't');
        // "sh!t" / "sh|t" -> inner punctuation acts as a vowel placeholder ('1'); a trailing "!" stays punctuation
        s = INNER_LEET_PUNCT.matcher(s).replaceAll("1");
        return s;
    }

    private static String stripNukta(String s) {
        return s.replace("\u093C", "");
    }

    private static String trimStars(String s) {
        int a = 0, b = s.length();
        while (a < b && s.charAt(a) == '*') a++;
        while (b > a && s.charAt(b - 1) == '*') b--;
        return s.substring(a, b);
    }

    // ------------------------------------------------------------------
    // Regex construction
    // ------------------------------------------------------------------

    private static List<String> fuzzyAll(List<String> terms) {
        List<String> out = new ArrayList<>(terms.size());
        for (String t : terms) out.add(fuzzy(t));
        return out;
    }

    /** "bullshit" -> b+u+l{2,}s+h+[i1*]+t+ : tolerates stretched letters, '1' for i/l and '*' for vowels. */
    private static String fuzzy(String term) {
        StringBuilder re = new StringBuilder();
        int i = 0;
        while (i < term.length()) {
            char c = term.charAt(i);
            int run = 1;
            while (i + run < term.length() && term.charAt(i + run) == c) run++;
            re.append(charClass(c)).append(run > 1 ? "{" + run + ",}" : "+");
            i += run;
        }
        return re.toString();
    }

    private static String charClass(char c) {
        return switch (c) {
            case 'a' -> "[a*]";
            case 'e' -> "[e*]";
            case 'i' -> "[i1*]";
            case 'o' -> "[o*]";
            case 'u' -> "[uv*]";
            case 'l' -> "[l1]";
            default -> Character.isLetterOrDigit(c) ? String.valueOf(c) : Pattern.quote(String.valueOf(c));
        };
    }
}
