import { detectType } from "./engine";

function chooseAgentReply(options: string[]): string {
  return options[Math.floor(Math.random() * options.length)];
}

/** Rule-based conversational vocabulary for the local assistant. This is not
 * a generative model: it handles common small-talk and help intents, then
 * leaves unsupported requests for a clear prompt instead of inventing facts. */
export function agentConversationReply(message: string): string | null {
  const text = message.trim().toLowerCase().replace(/[,;]+/g, " ").replace(/[.!?]+$/g, "").replace(/\s+/g, " ");
  if (/^(?:(?:hi|hello|hey|hiya|yo|howdy|sup)(?: there)?|good (?:morning|afternoon|evening|night)|morning|afternoon|what'?s up|what'?s good|how are you(?: doing)?(?: today)?|how'?s it going(?: today)?|how is everything)$/.test(text)) {
    return chooseAgentReply([
      "Hey! I’m here. What would you like to look up? Send a username, email, domain, IP address, or platform ID.",
      "Hi there. Give me an identifier or tell me what to check, and I’ll show which enabled sources actually reply.",
      "Hey! Ready when you are. What target should I check?",
    ]);
  }
  if (/^(?:thanks?(?: a lot| so much| a bunch)?|thank you(?: so much| very much)?|thx|ty|appreciate (?:it|you)|much appreciated|that helps|perfect thanks|cheers)$/.test(text)) {
    return chooseAgentReply(["You’re welcome. Send another target whenever you’re ready.", "Glad to help. I’m here if you want to check something else.", "Anytime—what would you like to look up next?"]);
  }
  if (/^(?:bye|goodbye|see you|later|gotta go|talk later)$/.test(text)) {
    return chooseAgentReply(["Take care. I’ll be here when you want to run another source-backed lookup.", "See you. Come back anytime with a username, email, domain, IP, or platform ID."]);
  }
  if (/^(?:sorry|my bad|oops|never mind|nevermind)$/.test(text)) {
    return chooseAgentReply(["No worries. We can start fresh whenever you’re ready.", "All good. What would you like to check instead?"]);
  }
  if (/^(?:yes|yeah|yea|yep|yup|sure|ok|okay|okey|alright|k|kk|got it|understood|sounds good|right)$/.test(text)) {
    return chooseAgentReply(["Got it. Send the identifier when you’re ready, and I’ll run only the checks enabled for it.", "Okay. What target should I look up?", "Whenever you’re ready, paste a username, email, domain, IP address, or platform ID."]);
  }
  if (/^(?:help|i need help|can you help(?: me)?|what can you do|what can you help with|what can i search|what do you support|what do you search|show modes|how does this work|how do i use this)$/.test(text)) {
    return "I can run source-backed lookups for usernames, emails, domains, IP addresses, and supported platform IDs. For a username, I query Kryptonite only; other lookup types use their enabled sources. Try ‘look up torvalds’ or paste a target. I don’t invent matches or claim AI analysis.";
  }
  if (/^(?:are you there|you there|are you working|status|what are you doing)$/.test(text)) {
    return "I’m here and ready. No lookup is running right now—send a target or tell me what you want to check.";
  }
  if (/^(?:are you ai|are you a bot|are you real|do you use ai|are you human|who are you|what is your name)$/.test(text)) {
    return "I’m Intel Agent, a lookup assistant—not a general-purpose AI model. I can recognize common requests, route supported identifiers, and report what the enabled public sources return; I don’t invent results.";
  }
  if (/^(?:what is kryptonite|what does kryptonite do|what do you mean by kryptonite)$/.test(text)) {
    return "Kryptonite is the configured public-source lookup used for usernames here. The result can include profile details and corpus records when the source returns them; it may return no match or incomplete data, and I’ll show that plainly.";
  }
  if (/^(?:nothing|nothing else|nothing to check|nothing for now|not now|no thanks|nah|nope thanks|i dont know|i don’t know|idk)$/.test(text)) {
    return chooseAgentReply(["No problem—nothing to check right now. If you meant ‘nothing’ as a username, say ‘look up username: nothing’ and I’ll check it.", "All good. I won’t start a lookup unless you give me a target or ask me to search one.", "No worries. Send a target whenever you’re ready; I won’t treat this as a username search."]);
  }
  if (/^(?:no|nope|not really|hmm|hmmm|maybe|cool|interesting|i see|makes sense|nice|great|sounds good|wow|really|wild|crazy|true|facts|bet|same|mood|what|huh)$/.test(text)) {
    return chooseAgentReply(["Got it. Want to check a specific username, email, domain, or IP address?", "Understood. If you have a target in mind, send it over and I’ll show the actual source responses.", "I’m listening. Tell me what you’d like to look up, or ask what kinds of checks are supported."]);
  }
  if (/^(?:bro|bruh|dude|man|buddy|friend)$/.test(text)) {
    return chooseAgentReply(["Hey. What’s up? I can help with a lookup or point you to the right kind of check.", "I’m here. What do you want to check—or are we just chatting for a bit?", "What’s going on? If you have a target, I’ll ask the sources and show what they actually return."]);
  }
  if (/^(?:lol|lmao|rofl|haha+|hehe+)$/.test(text)) {
    return chooseAgentReply(["Heh. Want to try a lookup, or did you just want to chat?", "At least the source checks are more serious than my joke. What should I check?", "I’m taking that as a laugh, not a username search. What’s next?"]);
  }
  if (/^(?:tell me a joke|make me laugh|say something funny)$/.test(text)) {
    return "I’m better at source checks than stand-up: I asked one username for a single result and it came back with a whole corpus. Want to try a real lookup?";
  }
  if (/^(?:i am confused|i’m confused|im confused|i don’t understand|i dont understand|what do i type|what should i enter)$/.test(text)) {
    return "No problem. Try ‘look up username: torvalds’, paste an @handle, or enter an email, domain, IP address, or supported platform ID. If a bare word is ambiguous, I’ll ask before searching.";
  }
  if (/^(?:that did not work|that didn’t work|it did not work|it didn’t work|something went wrong)$/.test(text)) {
    return "Sorry about that. If a lookup failed, the source may be unavailable or may have returned an error—not a clean no-match. You can try again or send me the exact message you saw.";
  }
  return null;
}

export function extractAgentTarget(message: string): string | null {
  const raw = message.trim();
  if (agentConversationReply(raw)) return null;
  const typedTarget = raw.match(/https?:\/\/[^\s,;]+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\d{1,3}\.){3}\d{1,3}|(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}/i)?.[0];
  if (typedTarget) return typedTarget.replace(/[.,!?;:)\]}]+$/, "") || null;
  const cleaned = raw
    .replace(/^(?:hey|hi|hello|good morning|good afternoon|good evening)[,! ]+/i, "")
    .replace(/^(?:intel agent[, :]?\s*)/i, "")
    .replace(/^(?:(?:can|could|would) you(?: please)?|please|i(?:'d| would) like to|i want to|i need to|i need you to)\s+/i, "")
    .replace(/^(?:please\s+)?(?:(?:run|do|perform)\s+(?:a\s+)?)?(?:look\s*up|lookup|search(?:\s+for)?|check(?:\s+(?:on|up))?|trace|investigate|find|analyze|research|scan)\s+/i, "")
    .replace(/^(?:a\s+|an\s+|the\s+|this\s+|my\s+)?(?:username|user name|handle|account|email address|email|domain|ip(?:\s+address)?|ipv4|full name|name)\s*(?:is|:|=)?\s*/i, "")
    .replace(/\s+(?:please|for me|thanks)[.!?]*$/i, "")
    .trim().replace(/^[,;:'’“”]+|[,;:!?\"'’“”]+$/g, "")
    .replace(/\s+(?:on|from|in)\s+(?:discord|github|reddit|instagram|tiktok|roblox|steam|youtube)$/i, "")
    .trim();
  if (!cleaned) return null;
  const hasLookupIntent = /\b(?:look\s*up|lookup|search|check|trace|investigate|find|analyze|research)\b/i.test(raw);
  if (!hasLookupIntent && cleaned.split(/\s+/).length > 1) return null;
  return cleaned;
}

/** A naked word could be either a message or a handle. Confirm before spending
 * a source lookup; explicit commands and @handles can run immediately. */
export function isAmbiguousBareUsername(message: string): boolean {
  const raw = message.trim();
  if (!raw || raw.startsWith("@") || agentConversationReply(raw)) return false;
  if (/\b(?:look\s*up|lookup|search|check|trace|investigate|find|analyze|research)\b/i.test(raw)) return false;
  if (!/^[\p{L}\p{N}_.-]{2,64}$/u.test(raw)) return false;
  return detectType(raw) === "username";
}
