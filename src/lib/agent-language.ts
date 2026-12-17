import { detectType } from "./engine";

function chooseAgentReply(options: string[]): string {
  return options[Math.floor(Math.random() * options.length)];
}

export type AgentLanguage = "en" | "es" | "tl" | "fr" | "de" | "ja";

const LANGUAGE_MARKERS: Array<[AgentLanguage, RegExp]> = [
  ["ja", /[\u3040-\u30ff\u3400-\u9fff]/],
  ["es", /\b(?:hola|buenos dias|buenas tardes|buenas noches|gracias|nada|ayuda|busca|buscar|usuario|puedes|que puedes|quien eres|si|adios|por favor)\b/],
  ["tl", /\b(?:kumusta|salamat|wala|tulong|hanapin|tingnan|suriin|ano ang|ano pwede|sino ka|oo|hindi|paalam|pakiusap)\b/],
  ["fr", /\b(?:bonjour|salut|merci|rien|aide|cherche|recherche|rechercher|verifie|vérifie|qui es tu|que peux tu|oui|non|au revoir)\b/],
  ["de", /\b(?:hallo|guten morgen|guten tag|guten abend|danke|nichts|hilfe|suche|prüfe|pruefe|wer bist du|was kannst du|ja|nein|tschuss|tschüss)\b/],
];

export function detectAgentLanguage(message: string): AgentLanguage {
  const normalized = message.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return LANGUAGE_MARKERS.find(([, marker]) => marker.test(normalized))?.[0] ?? "en";
}

const COPY: Record<Exclude<AgentLanguage, "en">, {
  greeting: string[]; thanks: string[]; nothing: string[]; help: string;
  yes: string[]; no: string; unknown: string; thinking: string[];
  started: (targetType: string, count: number) => string;
}> = {
  es: {
    greeting: ["¡Hola! ¿Qué quieres consultar? Puedes enviarme un usuario, correo, dominio, dirección IP o ID de plataforma.", "¡Buenas! Dime qué quieres revisar y te mostraré las respuestas de las fuentes disponibles."],
    thanks: ["¡De nada! Envíame otro objetivo cuando quieras.", "Con gusto. Aquí estaré si quieres revisar algo más."],
    nothing: ["No pasa nada; no iniciaré una búsqueda. Si ‘nada’ es un usuario, escribe «buscar usuario: nada».", "Entendido. No buscaré nada hasta que me des un objetivo o me pidas una búsqueda."],
    help: "Puedo consultar usuarios únicamente con Kryptonite; otros tipos usan sus fuentes habilitadas. Prueba «buscar usuario: torvalds» o pega un @usuario, correo, dominio o IP. Solo informo lo que responden las fuentes.",
    yes: ["Entendido. ¿Qué objetivo quieres consultar?", "De acuerdo. Enviaré solo las comprobaciones habilitadas."],
    no: "De acuerdo, no iniciaré la búsqueda. ¿Qué te gustaría hacer?",
    unknown: "Puedo conversar sobre consultas OSINT, pero necesito un objetivo o una petición más clara. Puedes escribir «buscar usuario: torvalds».",
    thinking: ["Estoy leyendo tu mensaje…", "Estoy preparando una respuesta…"],
    started: (type, count) => `Entendí que es ${type}. Consultaré ${count} fuente(s) habilitada(s) y mostraré sus respuestas por separado.`,
  },
  tl: {
    greeting: ["Kumusta! Ano ang gusto mong tingnan? Maaari kang magpadala ng username, email, domain, IP address, o platform ID.", "Hi! Sabihin mo kung ano ang susuriin at ipapakita ko kung ano talaga ang ibinalik ng mga source."],
    thanks: ["Walang anuman! Magpadala ka lang ng ibang target kapag handa ka na.", "Sige lang—nandito ako kung may iba ka pang gustong tingnan."],
    nothing: ["Ayos lang; hindi ako magsisimula ng paghahanap. Kung username ang ‘wala’, sabihin: “hanapin ang username: wala”.", "Naiintindihan ko. Hindi ako maghahanap hangga’t wala kang target o tahasang utos."],
    help: "Username lookup ay Kryptonite lang; ibang uri ay gumagamit ng kani-kanilang naka-enable na source. Subukan: “hanapin ang username: torvalds” o magpadala ng @username, email, domain, o IP.",
    yes: ["Sige. Anong target ang gusto mong tingnan?", "Okay. Gagamitin ko lang ang mga naka-enable na source."],
    no: "Sige, hindi ako maghahanap. Ano ang gusto mong gawin o pag-usapan?",
    unknown: "Matutulungan kita sa source-backed lookup. Magbigay ng target o mas malinaw na utos, gaya ng “hanapin ang username: torvalds”.",
    thinking: ["Binabasa ko ang mensahe mo…", "Inihahanda ko ang sagot…"],
    started: (type, count) => `Mukhang ${type} ito. Titingnan ko ang ${count} naka-enable na source at ihihiwalay ang mga sagot nila.`,
  },
  fr: {
    greeting: ["Bonjour ! Que souhaitez-vous consulter ? Envoyez un nom d’utilisateur, un e-mail, un domaine, une adresse IP ou un identifiant de plateforme.", "Salut ! Dites-moi quoi vérifier et je vous montrerai les réponses réelles des sources activées."],
    thanks: ["Avec plaisir ! Envoyez une autre cible quand vous voulez.", "Je vous en prie. Je suis là si vous souhaitez vérifier autre chose."],
    nothing: ["Pas de souci, je ne lance aucune recherche. Si « rien » est un pseudo, dites « cherche le nom d’utilisateur : rien ».", "Compris. Je ne chercherai rien sans cible ou demande explicite."],
    help: "Les pseudos passent uniquement par Kryptonite ; les autres recherches utilisent leurs sources activées. Essayez « cherche le nom d’utilisateur : torvalds » ou collez un @pseudo, e-mail, domaine ou IP.",
    yes: ["D’accord. Quelle cible souhaitez-vous consulter ?", "Compris. J’utiliserai uniquement les sources activées."],
    no: "D’accord, je ne lance pas la recherche. Que souhaitez-vous faire ?",
    unknown: "Je peux aider avec une recherche sourcée. Envoyez une cible ou une demande plus précise, par exemple « cherche le nom d’utilisateur : torvalds ».",
    thinking: ["Je lis votre message…", "Je prépare une réponse…"],
    started: (type, count) => `J’ai compris ${type}. Je consulte ${count} source(s) activée(s) et sépare leurs réponses.`,
  },
  de: {
    greeting: ["Hallo! Was möchtest du nachschlagen? Sende einen Benutzernamen, eine E-Mail, Domain, IP-Adresse oder Plattform-ID.", "Hi! Sag mir, was ich prüfen soll. Ich zeige dir die tatsächlichen Antworten der aktivierten Quellen."],
    thanks: ["Gern geschehen! Sende einfach ein weiteres Ziel, wenn du möchtest.", "Kein Problem. Ich bin da, wenn du noch etwas prüfen willst."],
    nothing: ["Alles gut, ich starte keine Suche. Falls „nichts“ ein Benutzername ist, schreibe „Suche Benutzername: nichts“.", "Verstanden. Ohne Ziel oder ausdrücklichen Suchauftrag starte ich nichts."],
    help: "Benutzernamen werden nur mit Kryptonite geprüft; andere Suchtypen nutzen ihre aktivierten Quellen. Probiere „Suche Benutzername: torvalds“ oder sende @Name, E-Mail, Domain oder IP.",
    yes: ["Alles klar. Was möchtest du nachschlagen?", "Verstanden. Ich nutze nur aktivierte Quellen."],
    no: "Okay, ich starte keine Suche. Was möchtest du stattdessen tun?",
    unknown: "Ich kann bei quellengestützten Suchen helfen. Sende ein Ziel oder eine klarere Anfrage, zum Beispiel „Suche Benutzername: torvalds“.",
    thinking: ["Ich lese deine Nachricht…", "Ich formuliere eine Antwort…"],
    started: (type, count) => `Ich habe ${type} erkannt. Ich prüfe ${count} aktivierte Quelle(n) und trenne ihre Antworten.`,
  },
  ja: {
    greeting: ["こんにちは。何を調べますか？ユーザー名、メールアドレス、ドメイン、IPアドレス、または対応するIDを送ってください。", "こんにちは。確認したい対象を教えてください。有効な情報源の実際の応答を表示します。"],
    thanks: ["どういたしまして。別の対象を調べたいときは送ってください。", "お役に立ててよかったです。ほかに確認したいことがあればどうぞ。"],
    nothing: ["わかりました。検索は開始しません。「nothing」をユーザー名として調べる場合は、ユーザー名を指定して検索してください。", "了解しました。対象または明確な検索指示があるまで検索しません。"],
    help: "ユーザー名の検索はKryptoniteのみを使用します。他の検索は有効な情報源を使います。「ユーザー名を検索: torvalds」のように入力するか、@ユーザー名、メール、ドメイン、IPを送ってください。",
    yes: ["わかりました。何を調べますか？", "了解です。有効な情報源だけを使って確認します。"],
    no: "わかりました。検索はしません。ほかに何をしましょうか？",
    unknown: "情報源に基づく検索を手伝えます。対象を送るか、「ユーザー名を検索: torvalds」のように具体的に入力してください。",
    thinking: ["メッセージを確認しています…", "返答を準備しています…"],
    started: (type, count) => `${type}として認識しました。有効な${count}件の情報源を確認し、応答を分けて表示します。`,
  },
};

export function agentThinkingText(message: string, phase: number): string {
  const lang = detectAgentLanguage(message);
  if (lang === "en") return phase === 0 ? "Reading your message…" : "Putting together a reply…";
  return COPY[lang].thinking[phase % COPY[lang].thinking.length];
}

export function agentLookupThinking(message: string): string {
  const language = detectAgentLanguage(message);
  if (language === "es") return "Estoy identificando el objetivo y las fuentes habilitadas…";
  if (language === "tl") return "Tinutukoy ko ang target at mga naka-enable na source…";
  if (language === "fr") return "J’identifie la cible et les sources activées…";
  if (language === "de") return "Ich ordne das Ziel den aktivierten Quellen zu…";
  if (language === "ja") return "対象と有効な情報源を確認しています…";
  return "Matching the identifier to enabled checks…";
}

export function agentAmbiguousPrompt(message: string, target: string): string {
  const language = detectAgentLanguage(message);
  if (language === "es") return `«${target}» podría ser un usuario o simplemente una palabra. No buscaré hasta que lo confirmes.`;
  if (language === "tl") return `Maaaring username lang o bahagi lang ng usapan ang “${target}”. Hindi ako maghahanap hangga’t hindi mo kinukumpirma.`;
  if (language === "fr") return `« ${target} » peut être un pseudo ou simplement un mot dans la conversation. Je ne lancerai rien sans confirmation.`;
  if (language === "de") return `„${target}“ könnte ein Benutzername oder nur ein Wort im Gespräch sein. Ohne Bestätigung starte ich keine Suche.`;
  if (language === "ja") return `「${target}」はユーザー名か、会話中の単語かもしれません。確認があるまで検索しません。`;
  return `“${target}” could be a username or just a word in the conversation. I won’t start a lookup unless you confirm.`;
}

export function agentLookupStart(message: string, type: string, count: number): string {
  const lang = detectAgentLanguage(message);
  if (lang === "en") return `I read that as ${type}. I’m checking ${count} enabled source${count === 1 ? "" : "s"} now. I’ll keep each reply tied to its source so we can separate evidence from gaps.`;
  const typeLabel = ({ Username: { es: "un nombre de usuario", tl: "username", fr: "un nom d’utilisateur", de: "einen Benutzernamen", ja: "ユーザー名" }, Email: { es: "un correo", tl: "email", fr: "un e-mail", de: "eine E-Mail-Adresse", ja: "メールアドレス" }, Domain: { es: "un dominio", tl: "domain", fr: "un domaine", de: "eine Domain", ja: "ドメイン" }, IP: { es: "una dirección IP", tl: "IP address", fr: "une adresse IP", de: "eine IP-Adresse", ja: "IPアドレス" } } as Record<string, Partial<Record<Exclude<AgentLanguage, "en">, string>>>)[type]?.[lang] ?? type.toLowerCase();
  return COPY[lang].started(typeLabel, count);
}

export function agentLookupComplete(message: string, outcome: "stopped" | "no-sources" | "no-results" | "partial" | "done", checks: number, failed: number, partial: number): string {
  const language = detectAgentLanguage(message);
  if (language === "en") {
    if (outcome === "stopped") return `I stopped after ${checks} checks. Replies already received remain below; unfinished checks aren’t a clean result.`;
    if (outcome === "no-sources") return "No sources are enabled for this identifier type. Review the module settings and try again.";
    if (outcome === "no-results") return "None of the enabled sources returned a response. I can’t call that a clean result; try again or review the source settings.";
    if (outcome === "partial") return `${checks} source checks replied; ${failed} were unavailable and ${partial} were partial. Each response is below. A match is a lead, not proof of identity.`;
    return `All ${checks} enabled source checks replied. Their results are below; a match is a lead to review, not proof of identity.`;
  }
  const messages: Record<Exclude<AgentLanguage, "en">, Record<typeof outcome, string>> = {
    es: { stopped: `Detuve la búsqueda después de ${checks} comprobaciones. Las respuestas recibidas siguen abajo; lo pendiente no es un resultado negativo.`, "no-sources": "No hay fuentes habilitadas para este tipo de identificador. Revisa la configuración e inténtalo de nuevo.", "no-results": "Ninguna fuente habilitada respondió. Esto no confirma que no haya resultados; inténtalo de nuevo más tarde.", partial: `${checks} fuentes respondieron; ${failed} no estuvieron disponibles y ${partial} dieron respuestas parciales. Cada respuesta aparece abajo. Una coincidencia no confirma identidad.`, done: `Respondieron las ${checks} fuentes habilitadas. Los resultados aparecen abajo; una coincidencia es una pista, no una identidad confirmada.` },
    tl: { stopped: `Itinigil ko ang paghahanap pagkatapos ng ${checks} check. Nasa ibaba pa rin ang mga natanggap na sagot; hindi malinis na resulta ang mga hindi natapos.`, "no-sources": "Walang naka-enable na source para sa ganitong identifier. Suriin ang settings at subukan muli.", "no-results": "Walang sumagot na naka-enable na source. Hindi ito patunay na walang record; subukan muli mamaya.", partial: `${checks} source ang sumagot; ${failed} ang hindi available at ${partial} ang partial. Nasa ibaba ang bawat sagot. Hindi patunay ng pagkakakilanlan ang match.`, done: "Sumagot ang lahat ng naka-enable na source. Nasa ibaba ang mga resulta; lead lang ang match at hindi kumpirmadong identity." },
    fr: { stopped: `J’ai arrêté après ${checks} vérifications. Les réponses reçues restent ci-dessous ; les vérifications inachevées ne sont pas un résultat négatif.`, "no-sources": "Aucune source n’est activée pour ce type d’identifiant. Vérifiez les paramètres puis réessayez.", "no-results": "Aucune source activée n’a répondu. Cela ne confirme pas l’absence de données ; réessayez plus tard.", partial: `${checks} sources ont répondu ; ${failed} étaient indisponibles et ${partial} partielles. Les réponses sont ci-dessous. Une correspondance ne prouve pas une identité.`, done: `Les ${checks} sources activées ont répondu. Les résultats sont ci-dessous ; une correspondance reste une piste, pas une identité confirmée.` },
    de: { stopped: `Ich habe nach ${checks} Prüfungen gestoppt. Bereits erhaltene Antworten bleiben unten; unfertige Prüfungen sind kein negatives Ergebnis.`, "no-sources": "Für diesen Identifikatortyp sind keine Quellen aktiviert. Einstellungen prüfen und erneut versuchen.", "no-results": "Keine aktivierte Quelle hat geantwortet. Das beweist nicht, dass keine Daten existieren; später erneut versuchen.", partial: `${checks} Quellen antworteten; ${failed} waren nicht verfügbar und ${partial} nur teilweise. Alle Antworten stehen unten. Ein Treffer beweist keine Identität.`, done: `Alle ${checks} aktivierten Quellen haben geantwortet. Ergebnisse stehen unten; ein Treffer ist ein Hinweis, keine bestätigte Identität.` },
    ja: { stopped: `${checks}件を確認したところで停止しました。受信済みの応答は下に表示されています。未完了の確認は「該当なし」を意味しません。`, "no-sources": "この識別子の種類に有効な情報源がありません。設定を確認して再試行してください。", "no-results": "有効な情報源から応答がありませんでした。データがない証明ではありません。後でもう一度お試しください。", partial: `${checks}件の情報源が応答しました。${failed}件は利用できず、${partial}件は部分的な応答でした。結果は下に表示されています。一致は本人確認を意味しません。`, done: `有効な${checks}件の情報源が応答しました。結果は下に表示されています。一致は確認済みの本人情報ではなく、調査の手がかりです。` },
  };
  return messages[language][outcome];
}

export function isAgentConfirmation(message: string): "yes" | "no" | null {
  const text = message.trim().toLocaleLowerCase().replace(/[.!?]+$/g, "");
  if (/^(?:yes|yeah|yea|yep|yup|sure|ok|okay|okey|alright|k|kk|got it|understood|sounds good|right|go ahead|do it|search it|check it|please do)$/.test(text)
    || /^(?:sí|si|claro|vale|de acuerdo|adelante|por favor|oui|d'accord|vas-y|ja|genau|mach weiter|ok|はい|そうして|検索して|oo|sige|sige na)$/.test(text)) return "yes";
  if (/^(?:no|nope|nah|cancel|not that|just chatting|no thanks|non|annuler|ne cherche pas|nein|abbrechen|nicht suchen|いいえ|やめて|hindi|huwag|wag)$/.test(text)) return "no";
  return null;
}

/** Rule-based conversational vocabulary for the local assistant. This is not
 * a generative model: it handles common small-talk and help intents, then
 * leaves unsupported requests for a clear prompt instead of inventing facts. */
function localizedConversationReply(text: string, language: AgentLanguage): string | null {
  if (language === "en") return null;
  const copy = COPY[language];
  const greeting = language === "es" ? /^(?:hola|buenos d[ií]as|buenas tardes|buenas noches|qu[eé] tal|c[oó]mo est[aá]s)$/
    : language === "tl" ? /^(?:kumusta|kamusta|magandang umaga|magandang hapon|magandang gabi|uy|hello)$/
    : language === "fr" ? /^(?:bonjour|bonsoir|salut|coucou|comment [cç]a va|[cç]a va)$/
    : language === "de" ? /^(?:hallo|guten morgen|guten tag|guten abend|moin|wie gehts|wie geht es dir)$/
    : /^(?:こんにちは|こんばんは|おはよう|やあ|元気ですか|調子はどう)$/;
  if (greeting.test(text)) return chooseAgentReply(copy.greeting);
  const thanks = language === "es" ? /^(?:gracias|muchas gracias|te lo agradezco)$/
    : language === "tl" ? /^(?:salamat|maraming salamat|thanks)$/
    : language === "fr" ? /^(?:merci|merci beaucoup|je te remercie)$/
    : language === "de" ? /^(?:danke|vielen dank|danke sch[oö]n)$/
    : /^(?:ありがとう|ありがとうございます|どうもありがとう)$/;
  if (thanks.test(text)) return chooseAgentReply(copy.thanks);
  const nothing = language === "es" ? /^(?:nada|nada m[aá]s|nada por ahora|no s[eé]|no lo s[eé])$/
    : language === "tl" ? /^(?:wala|wala muna|wala na|hindi ko alam)$/
    : language === "fr" ? /^(?:rien|rien pour l'instant|pas maintenant|je ne sais pas)$/
    : language === "de" ? /^(?:nichts|nichts weiter|nichts im moment|ich wei[ßs] nicht)$/
    : /^(?:何もない|特にない|今はいい|わかりません|分かりません)$/;
  if (nothing.test(text)) return chooseAgentReply(copy.nothing);
  const help = language === "es" ? /^(?:ayuda|qu[eé] puedes hacer|qu[eé] sabes hacer|c[oó]mo funciona|c[oó]mo uso esto|qui[eé]n eres)$/
    : language === "tl" ? /^(?:tulong|ano ang kaya mo|ano ang puwede mong gawin|paano ito gumagana|sino ka)$/
    : language === "fr" ? /^(?:aide|que peux tu faire|comment [cç]a marche|comment utiliser|qui es tu)$/
    : language === "de" ? /^(?:hilfe|was kannst du|wie funktioniert das|wie benutze ich das|wer bist du)$/
    : /^(?:助けて|何ができますか|何ができる|使い方|どう使う|あなたは誰)$/;
  if (help.test(text)) return copy.help;
  const yes = language === "es" ? /^(?:s[ií]|claro|vale|de acuerdo|adelante)$/
    : language === "tl" ? /^(?:oo|opo|sige|sige na|oo naman)$/
    : language === "fr" ? /^(?:oui|d'accord|bien s[uû]r|vas y)$/
    : language === "de" ? /^(?:ja|genau|stimmt|mach weiter)$/
    : /^(?:はい|そうです|お願いします|進めて)$/;
  if (yes.test(text)) return chooseAgentReply(copy.yes);
  const no = language === "es" ? /^(?:no|no gracias|mejor no)$/
    : language === "tl" ? /^(?:hindi|huwag|wag na|ayoko)$/
    : language === "fr" ? /^(?:non|non merci|pas du tout)$/
    : language === "de" ? /^(?:nein|lieber nicht|abbrechen)$/
    : /^(?:いいえ|やめて|やめます)$/;
  if (no.test(text)) return copy.no;
  if (/^(?:are you ai|are you a bot|are you real|do you use ai|are you human|who are you|what is your name|eres una ia|eres un bot|eres real|qui es tu|bist du eine ki|あなたはai|あなたは誰)/i.test(text)) {
    return language === "es" ? "Soy Intel Agent, un asistente de consultas, no un modelo de IA general. Identifico solicitudes habituales y muestro lo que responden las fuentes; no invento resultados."
      : language === "tl" ? "Ako si Intel Agent, isang lookup assistant at hindi general-purpose AI. Ipinapakita ko lang ang aktuwal na sagot ng mga source at hindi ako nag-iimbento ng resulta."
      : language === "fr" ? "Je suis Intel Agent, un assistant de recherche, pas un modèle d’IA généraliste. Je rapporte les réponses des sources sans inventer de résultats."
      : language === "de" ? "Ich bin Intel Agent, ein Recherche-Assistent und kein allgemeines KI-Modell. Ich gebe Quellenantworten wieder und erfinde keine Ergebnisse."
      : "Intel Agentは検索アシスタントで、汎用AIモデルではありません。情報源の応答を表示し、結果を作りません。";
  }
  return null;
}

export function agentConversationReply(message: string): string | null {
  const text = message.trim().toLowerCase().replace(/[,;]+/g, " ").replace(/[.!?。！？]+$/g, "").replace(/\s+/g, " ");
  const language = detectAgentLanguage(text);
  const isLookupIntent = /\b(?:look\s*up|lookup|search|check|trace|investigate|find|analyze|research|scan|busca|buscar|investiga|revisa|consulta|rastrea|hanapin|tingnan|suriin|imbestigahan|cherche|recherche|rechercher|v[eé]rifie|trouve|analyse|suche|pr[uü]fe|untersuche|finde)\b/i.test(text)
    || /(?:検索して|探して|調べて|確認して)/.test(text)
    || /https?:\/\/|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\d{1,3}\.){3}\d{1,3}/i.test(text);
  if (isLookupIntent) return null;
  const localized = localizedConversationReply(text, language);
  if (localized) return localized;
  if (language !== "en" && /^[\p{L}\p{M}\p{N}\s'’!?.,-]+$/u.test(text)) return COPY[language].unknown;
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
    return "I can run source-backed lookups for usernames, emails, domains, IP addresses, and supported platform IDs. Username lookups use their dedicated source; other lookup types use their enabled sources. Try ‘look up torvalds’ or paste a target. I don’t invent matches or claim AI analysis.";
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
    .replace(/^(?:hey|hi|hello|good morning|good afternoon|good evening|hola|buenos d[ií]as|buenas tardes|bonjour|salut|hallo|kumusta|magandang umaga)[,!，、 ]+/i, "")
    .replace(/^(?:intel agent[, :]?\s*)/i, "")
    .replace(/^(?:(?:por favor\s+)?(?:busca|buscar|investiga|revisa|consulta|rastrea)|(?:paki)?(?:hanapin|tingnan|suriin|imbestigahan)|(?:cherche|recherche|rechercher|v[eé]rifie|trouve|analyse)|(?:suche|pr[uü]fe|untersuche|finde))\s+/i, "")
    .replace(/^(?:ユーザー名|アカウント名|アカウント|メールアドレス|ドメイン|ipアドレス)?\s*(?:を)?\s*(?:検索して|探して|調べて|確認して)\s*/i, "")
    .replace(/\s*(?:を)?(?:検索して|探して|調べて|確認して)$/i, "")
    .replace(/^(?:el\s+)?(?:nombre de usuario|usuario|cuenta|correo|dominio|ip)\s*(?:es|:|=)?\s*/i, "")
    .replace(/^(?:le\s+)?(?:nom d’utilisateur|nom d'utilisateur|pseudo|compte|e-mail|email|domaine|ip)\s*(?:est|:|=)?\s*/i, "")
    .replace(/^(?:der\s+)?(?:benutzername|nutzername|konto|e-mail|email|domain|ip)\s*(?:ist|:|=)?\s*/i, "")
    .replace(/^(?:ang\s+)?(?:username|account|email|domain|ip)\s*(?:ay|:|=)?\s*/i, "")
    .replace(/^(?:(?:can|could|would) you(?: please)?|please|i(?:'d| would) like to|i want to|i need to|i need you to)\s+/i, "")
    .replace(/^(?:please\s+)?(?:(?:run|do|perform)\s+(?:a\s+)?)?(?:look\s*up|lookup|search(?:\s+for)?|check(?:\s+(?:on|up))?|trace|investigate|find|analyze|research|scan)\s+/i, "")
    .replace(/^(?:a\s+|an\s+|the\s+|this\s+|my\s+)?(?:username|user name|handle|account|email address|email|domain|ip(?:\s+address)?|ipv4|full name|name)\s*(?:is|:|=)?\s*/i, "")
    .replace(/\s+(?:please|for me|thanks)[.!?]*$/i, "")
    .trim().replace(/^[,;:'’“”]+|[,;:!?\"'’“”]+$/g, "")
    .replace(/\s+(?:on|from|in)\s+(?:discord|github|reddit|instagram|tiktok|roblox|steam|youtube)$/i, "")
    .trim();
  if (!cleaned) return null;
  const hasLookupIntent = /\b(?:look\s*up|lookup|search|check|trace|investigate|find|analyze|research|busca|buscar|investiga|revisa|consulta|rastrea|hanapin|tingnan|suriin|imbestigahan|cherche|recherche|rechercher|v[eé]rifie|trouve|analyse|suche|pr[uü]fe|untersuche|finde)\b/i.test(raw)
    || /(?:検索して|探して|調べて|確認して)/.test(raw);
  if (!hasLookupIntent && cleaned.split(/\s+/).length > 1) return null;
  return cleaned;
}

/** A naked word could be either a message or a handle. Confirm before spending
 * a source lookup; explicit commands and @handles can run immediately. */
export function isAmbiguousBareUsername(message: string): boolean {
  const raw = message.trim();
  if (!raw || raw.startsWith("@") || agentConversationReply(raw)) return false;
  if (/\b(?:look\s*up|lookup|search|check|trace|investigate|find|analyze|research|busca|buscar|investiga|revisa|consulta|rastrea|hanapin|tingnan|suriin|imbestigahan|cherche|recherche|rechercher|v[eé]rifie|trouve|analyse|suche|pr[uü]fe|untersuche|finde)\b/i.test(raw)
    || /(?:検索して|探して|調べて|確認して)/.test(raw)) return false;
  if (!/^[\p{L}\p{N}_.-]{2,64}$/u.test(raw)) return false;
  return detectType(raw) === "username";
}
