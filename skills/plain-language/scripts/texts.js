// The word lists and checks for running text, and the scan that collects that text in a page.
//
// In a page: plainLanguageScan("body", { limits: { nl: 20, en: 25 } }) returns the passages with their signals.
// In Node: run this file in a vm context and use PLAIN_LANGUAGE.analyze(sentenceTexts, lang).
//
// A signal is a reason to read a passage, never a verdict. The order comes from a weight that stays internal: it is
// not a readability score, and nothing here says what level a text has.

var PLAIN_LANGUAGE = (() => {
  // Words in a sentence before it's flagged. nl: IPLO, "niet meer dan 15 tot 20 woorden". en: WCAG technique G153.
  const LIMITS = { nl: 20, en: 25 };
  const LONG_WORD = { nl: 16, en: 14 }; // letters
  const WEIGHTS = { "long-sentence": 3, "stacked-conditions": 3, "formal-word": 1.5, "long-word": 0.7, passive: 0.8, "noun-style": 1, "double-negative": 2, abbreviation: 0.5 };

  // "beëindigen beëindigt beëindigd": "stoppen" lists every form of one word, because only the exact form matches
  const forms = (list) => Object.fromEntries(Object.entries(list).flatMap(([all, plain]) => all.split(" ").map((form) => [form, plain])));

  // Formal word: plain alternatives. A lead: the plain word has to fit the sentence.
  // Leave out everyday words (melden, gegevens), words with another common meaning (voldoen aan, uiterlijk) and terms a
  // reader needs, which want an explanation (aanmaning, declareren). They would flag almost every page.
  const FORMAL = {
    nl: forms({
      aangaande: "over",
      "aanspraak aanspraken": "recht",
      aanvang: "begin",
      "aanwenden aanwendt aanwendde aanwendden aangewend aangewende": "gebruiken",
      abusievelijk: "per ongeluk",
      additioneel: "extra",
      additionele: "extra",
      alsmede: "en",
      alsook: "en",
      alvorens: "voordat",
      behoudens: "behalve",
      betreffende: "over",
      "bewerkstelligen bewerkstellig bewerkstelligt bewerkstelligde bewerkstelligden bewerkstelligd": "zorgen voor",
      conform: "volgens",
      "creëren creëer creëert creëerde creëerden gecreëerd gecreëerde": "maken",
      derhalve: "daarom",
      desalniettemin: "toch",
      desbetreffende: "die, dat",
      desgewenst: "als je wilt",
      dienaangaande: "daarover",
      diens: "zijn",
      dientengevolge: "daardoor",
      doch: "maar",
      echter: "maar",
      evenals: "en ook",
      geenszins: "niet",
      gelieve: "wil je",
      "geschieden geschiedde geschiedden": "gebeuren",
      geschiedt: "gebeurt",
      heden: "vandaag",
      hetgeen: "wat",
      hieromtrent: "hierover",
      hiertoe: "hiervoor",
      "implementeren implementeer implementeert implementeerde implementeerden geïmplementeerd geïmplementeerde": "invoeren",
      "impliceert impliceren impliceerde impliceerden": "betekent",
      indien: "als",
      ingevolge: "volgens",
      inzake: "over",
      jegens: "tegenover",
      krachtens: "volgens",
      middels: "met",
      mits: "alleen als",
      nadien: "daarna",
      niettemin: "toch",
      nopens: "over",
      omtrent: "over",
      "onderhavige onderhavig": "deze, dit",
      ongeacht: "het maakt niet uit",
      "onverwijld onverwijlde": "meteen",
      "prioriteit prioriteiten": "voorrang",
      reeds: "al",
      relevant: "belangrijk",
      relevante: "belangrijke",
      "restitutie restituties": "terugbetaling",
      "retourneren retourneer retourneert retourneerde retourneerden geretourneerd geretourneerde": "terugsturen",
      "schriftelijk schriftelijke": "per brief of e-mail",
      teneinde: "om",
      teruggave: "terugbetaling",
      tevens: "ook",
      thans: "nu",
      uitsluitend: "alleen",
      veelal: "vaak",
      "vereist vereiste": "nodig",
      "verstrekken verstrek verstrekte verstrekten": "geven",
      verstrekt: "geeft, gegeven",
      "vigerende vigerend": "geldende",
      vooralsnog: "voorlopig",
      "voornoemde voornoemd": "deze",
      voorts: "ook",
      wederom: "weer",
      woonachtig: "woont",
      "zorgdragen zorgdraagt zorgdroeg zorgdroegen": "zorgen",
      zulks: "dit",
      // Small words
      aldus: "zo",
      bijgevolg: "daarom",
      daarentegen: "maar",
      daaromtrent: "daarover",
      dermate: "zo",
      desondanks: "toch",
      dusdanig: "zo",
      dusdanige: "zo'n, zulke",
      eveneens: "ook",
      hoofdzakelijk: "vooral",
      jongstleden: "afgelopen",
      momenteel: "nu",
      nagenoeg: "bijna",
      nimmer: "nooit",
      omstreeks: "rond",
      periodiek: "regelmatig",
      slechts: "alleen, maar",
      spoedig: "snel",
      terstond: "meteen",
      voorheen: "eerder, vroeger",
      voornamelijk: "vooral",
      wegens: "door",
      wellicht: "misschien",
      zodoende: "daardoor",
      // Verbs
      "aanleveren aanlevert aangeleverd aanleverde aanleverden aangeleverde": "sturen, geven",
      "aantonen aantoont aangetoond aantoonde aantoonden aangetoonde": "laten zien, bewijzen",
      "aanvangen aanvangt aangevangen aanving aanvingen": "beginnen",
      "accorderen accordeert geaccordeerd accordeer accordeerde accordeerden geaccordeerde": "goedkeuren",
      "beëindigen beëindigt beëindigd beëindig beëindigde beëindigden": "stoppen",
      "beogen beoogt beoogd beoogde beoog beoogden": "willen",
      "bevorderen bevordert bevorderd bevorder bevorderde bevorderden": "helpen, beter maken",
      "bekrachtigen bekrachtigt bekrachtigd bekrachtig bekrachtigde bekrachtigden": "officieel goedkeuren",
      "continueren continueert gecontinueerd continueer continueerde continueerden gecontinueerde": "doorgaan met",
      "effectueren effectueert geëffectueerd effectueer effectueerde effectueerden geëffectueerde": "uitvoeren",
      "evalueren evalueert geëvalueerd evalueer evalueerde evalueerden geëvalueerde": "bespreken hoe het ging",
      "faciliteren faciliteert gefaciliteerd faciliteer faciliteerde faciliteerden gefaciliteerde": "helpen, mogelijk maken",
      "hanteren hanteert gehanteerd hanteer hanteerde hanteerden gehanteerde": "gebruiken",
      "initiëren initieert geïnitieerd initieer initieerde initieerden geïnitieerde": "beginnen met",
      "inwinnen inwint ingewonnen inwon inwonnen": "vragen",
      "muteren muteert gemuteerd muteer muteerde muteerden gemuteerde": "veranderen",
      "nalaten nalaat nagelaten naliet nalieten": "niet doen",
      "nuttigen nuttigt genuttigd nuttigde nuttigden genuttigde": "eten, drinken",
      "ondervinden ondervindt ondervonden ondervind ondervond": "merken, hebben",
      "optimaliseren optimaliseert geoptimaliseerd optimaliseer optimaliseerde optimaliseerden geoptimaliseerde": "beter maken",
      "participeren participeert geparticipeerd participeer participeerde participeerden": "meedoen",
      "raadplegen raadpleegt geraadpleegd raadpleeg raadpleegde raadpleegden geraadpleegde": "lezen, bekijken",
      "specificeren specificeert gespecificeerd specificeer specificeerde specificeerden gespecificeerde": "precies vertellen",
      "toekennen toekent toegekend toekende toekenden toegekende": "geven",
      "toelichten toelicht toegelicht toelichtte toelichtten toegelichte": "uitleggen",
      "toezenden toezendt toegezonden toezond toezonden": "sturen",
      "verifiëren verifieert geverifieerd verifieer verifieerde verifieerden geverifieerde": "controleren",
      "verlenen verleent verleend verleen verleende verleenden": "geven",
      "vermelden vermeldt vermeld vermeldde vermeldden vermelde": "noemen, opschrijven",
      "verschaffen verschaft verschaf verschafte verschaften": "geven",
      "verschuldigd verschuldigde": "moeten betalen",
      "vervaardigen vervaardigt vervaardigd vervaardig vervaardigde vervaardigden": "maken",
      "verwerven verwerft verworven verwerf verwierf verwierven": "krijgen",
      "verzoeken verzoekt verzocht verzochte verzochten": "vragen",
      // Nouns
      "beschikking beschikkingen": "besluit (\"ter beschikking stellen\": geven)",
      "calamiteit calamiteiten": "ramp, groot probleem",
      "consequentie consequenties": "gevolg",
      correspondentie: "brieven en e-mails",
      "criteria criterium": "eisen",
      "discrepantie discrepanties": "verschil",
      hoedanigheid: "rol",
      instemming: "toestemming",
      "kennisgeving kennisgevingen": "bericht",
      "mutatie mutaties": "verandering (bij de bank: bij- of afschrijving)",
      "nota nota's nota’s": "rekening",
      "omissie omissies": "fout, iets wat ontbreekt",
      "rectificatie rectificaties": "verbetering van een fout",
      "toelichting toelichtingen": "uitleg",
      // Adjectives
      "adequaat adequate": "goed, goed genoeg",
      benodigde: "nodige",
      "frequent frequente": "vaak",
      "gangbaar gangbare": "gewoon, normaal",
      "incidenteel incidentele": "af en toe",
      "integraal integrale": "helemaal, als geheel",
      "kosteloos kosteloze": "gratis",
      "noodzakelijk noodzakelijke": "nodig",
      "optioneel optionele": "niet verplicht",
      "rechtmatig rechtmatige": "volgens de wet",
      "rechtsgeldig rechtsgeldige": "geldig volgens de wet",
      "separaat separate": "apart",
      "significant significante": "duidelijk, groot",
      "structureel structurele": "blijvend",
      "substantieel substantiële": "groot, veel",
      "toereikend toereikende": "genoeg",
      "voltallig voltallige": "compleet, met iedereen"
    }),
    en: forms({
      accordingly: "so",
      additional: "more, extra",
      aforementioned: "this",
      "ascertain ascertains ascertained ascertaining": "find out",
      "commence commences commenced commencing": "start",
      commencement: "start",
      "constitutes constitute constituted constituting": "is",
      "endeavour endeavours endeavoured endeavouring": "try",
      "endeavor endeavors endeavored endeavoring": "try",
      "expedite expedites expedited expediting": "speed up",
      "facilitate facilitates facilitated facilitating": "help",
      forthwith: "now",
      furthermore: "also",
      hereby: "(leave out)",
      herein: "here",
      hereinafter: "from here on",
      heretofore: "until now",
      henceforth: "from now on",
      inasmuch: "because",
      ineligible: "not allowed",
      "utilise utilises utilised utilising": "use",
      "utilize utilizes utilized utilizing": "use",
      utilisation: "use",
      utilization: "use",
      notwithstanding: "even though",
      "obtain obtains obtained obtaining": "get",
      pursuant: "under",
      prior: "before, earlier",
      "procure procures procured procuring": "get",
      "reimbursement reimbursements": "money back",
      "remittance remittances": "payment",
      remuneration: "pay",
      "requisite requisites": "needed",
      subsequent: "later, next (\"subsequent to\": after)",
      subsequently: "later",
      "terminate terminates terminated terminating": "end",
      termination: "end",
      thereafter: "after that",
      thereof: "of it",
      thereto: "to it",
      therein: "in it",
      "undertake undertakes undertook undertaken undertaking": "do",
      whereas: "but",
      whereby: "by which",
      wherein: "in which",
      whilst: "while",
      solely: "only",
      shall: "must, will",
      aforesaid: "this",
      "deem deems deeming": "think",
      deemed: "seen as",
      "leverage leverages leveraged leveraging": "use",
      moreover: "also",
      nevertheless: "but",
      nonetheless: "but",
      predicated: "based",
      sufficient: "enough",
      "attain attains attained attaining": "reach",
      "demonstrate demonstrates demonstrated demonstrating": "show",
      // Linking words
      albeit: "but, although",
      annually: "every year",
      approximately: "about",
      consequently: "so",
      exclusively: "only",
      hence: "so",
      initially: "at first",
      likewise: "also",
      namely: "that is",
      periodically: "from time to time",
      predominantly: "mostly",
      primarily: "mainly",
      promptly: "quickly, right away",
      regarding: "about",
      respectively: "(rewrite: say which belongs to which)",
      simultaneously: "at the same time",
      thereby: "so, in this way",
      thus: "so",
      upon: "on, when",
      whereupon: "and then",
      // Verbs
      "accumulate accumulates accumulated accumulating": "build up",
      "acknowledge acknowledges acknowledged acknowledging": "say that you got it, accept",
      "acquire acquires acquired acquiring": "get, buy",
      "allocate allocates allocated allocating": "give, set aside",
      "amend amends amended amending": "change",
      "anticipate anticipates anticipated anticipating": "expect",
      "append appends appended appending": "add",
      "assist assists assisted assisting": "help",
      "authorise authorises authorised authorising": "allow",
      "authorize authorizes authorized authorizing": "allow",
      "cease ceases ceased ceasing": "stop",
      "clarify clarifies clarified clarifying": "make clear, explain",
      "collaborate collaborates collaborated collaborating": "work together",
      "comprise comprises comprised comprising": "include, be made up of",
      "conceal conceals concealed concealing": "hide",
      "consult consults consulted": "ask, read",
      "disburse disburses disbursed disbursing": "pay out",
      "disclose discloses disclosed disclosing": "tell, share",
      "discontinue discontinues discontinued discontinuing": "stop",
      "dispatch dispatches dispatched dispatching": "send",
      "eliminate eliminates eliminated eliminating": "remove",
      "encounter encounters encountered encountering": "have, meet",
      "enquire enquires enquired enquiring": "ask",
      "inquire inquires inquired inquiring": "ask",
      "ensure ensures ensured ensuring": "make sure",
      "establish establishes established establishing": "set up, find out",
      "evaluate evaluates evaluated evaluating": "check, judge",
      "exceed exceeds exceeded exceeding": "be more than",
      "execute executes executed executing": "do, carry out (with documents: sign)",
      "finalise finalises finalised finalising": "finish",
      "finalize finalizes finalized finalizing": "finish",
      "forfeit forfeits forfeited forfeiting": "lose",
      "implement implements implemented implementing": "put in place, start using",
      "incur incurs incurred incurring": "have to pay",
      "indicate indicates indicated indicating": "show, tell",
      "initiate initiates initiated initiating": "start",
      "modify modifies modified modifying": "change",
      "notify notifies notified notifying": "tell",
      "omit omits omitted omitting": "leave out",
      "participate participates participated participating": "take part",
      "possess possesses possessed possessing": "have",
      "prohibit prohibits prohibited prohibiting": "not allow",
      "purchase purchases purchased purchasing": "buy",
      "rectify rectifies rectified rectifying": "fix, correct",
      "reimburse reimburses reimbursed reimbursing": "pay back",
      "reinstate reinstates reinstated reinstating": "start again, give back",
      "relinquish relinquishes relinquished relinquishing": "give up",
      "remit remits remitted remitting": "pay, send",
      "reside resides resided residing": "live",
      "retain retains retained retaining": "keep",
      "revoke revokes revoked revoking": "cancel, take back",
      "seek seeks sought seeking": "ask for, look for",
      "specify specifies specified specifying": "say exactly",
      "substantiate substantiates substantiated substantiating": "prove",
      "suspend suspends suspended suspending": "stop for a while",
      "transmit transmits transmitted transmitting": "send",
      "verify verifies verified verifying": "check",
      "waive waives waived waiving": "give up, not ask for",
      "withhold withholds withheld withholding": "keep back",
      // Nouns
      "acknowledgement acknowledgements acknowledgment acknowledgments": "message that we got it",
      "amendment amendments": "change",
      correspondence: "letters and emails",
      "criteria criterion": "rules, things you need",
      "discrepancy discrepancies": "difference",
      "expenditure expenditures": "spending",
      inception: "start",
      "modification modifications": "change",
      "omission omissions": "something left out",
      "recipient recipients": "person who gets it",
      // Adjectives
      adequate: "enough",
      adverse: "bad, harmful",
      applicable: "that applies to you",
      appropriate: "right, suitable",
      discretionary: "optional, our choice",
      erroneous: "wrong",
      excessive: "too much",
      inadequate: "not enough",
      insufficient: "not enough",
      mandatory: "you must do it",
      numerous: "many",
      payable: "to be paid",
      pertinent: "about this",
      preliminary: "first, not final",
      provisional: "for now, not final",
      relevant: "that applies here",
      supplementary: "extra",
      void: "not valid"
    })
  };
  const PHRASES = {
    nl: {
      "met betrekking tot": "over",
      "ten behoeve van": "voor",
      "ten aanzien van": "over",
      "in het kader van": "voor, vanwege",
      "op grond van": "volgens, door",
      "door middel van": "met",
      "in verband met": "door, vanwege",
      "voor zover": "als",
      "dient te": "moet",
      "dienen te": "moeten",
      "diende te": "moest",
      "dienden te": "moesten",
      "dien je": "moet je",
      "dient u": "moet u",
      "ter zake van": "over",
      "met inachtneming van": "volgens",
      "te allen tijde": "altijd",
      "ten gevolge van": "door",
      "in geval van": "bij",
      "komt te vervallen": "vervalt",
      "over te gaan tot": "(het werkwoord zelf)",
      "onder vermelding van": "en noem daarbij",
      "beschikken over": "hebben",
      "beschikt over": "heeft, hebt",
      "beschikte over": "had",
      "beschikten over": "hadden",
      "fungeren als": "werken als",
      "fungeert als": "werkt als",
      "fungeerde als": "werkte als",
      "fungeerden als": "werkten als",
      "resulteren in": "zorgen voor",
      "resulteert in": "zorgt voor",
      "resulteerde in": "zorgde voor",
      "resulteerden in": "zorgden voor",
      "voortvloeien uit": "komen door",
      "voortvloeit uit": "komt door",
      "vloeit voort uit": "komt door",
      "in aanmerking": "kunnen krijgen",
      "in behandeling nemen": "bekijken, ermee aan de slag gaan",
      "in behandeling neemt": "bekijkt",
      "in behandeling genomen": "bekeken",
      "in het bezit van": "hebben",
      "in gebreke": "niet doen wat is afgesproken",
      "in rekening": "laten betalen",
      "in tegenstelling tot": "anders dan",
      "kennisnemen van": "lezen",
      "kennis nemen van": "lezen",
      "met ingang van": "vanaf",
      "met terugwerkende kracht": "ook voor de tijd hiervoor",
      "met uitzondering van": "behalve",
      "naar aanleiding van": "door, vanwege",
      "onder voorbehoud": "het kan nog veranderen",
      "te zijner tijd": "later",
      "ten laste van": "betaald door",
      "ter hoogte van": "van (bij een bedrag), bij (bij een plaats)",
      "van toepassing": "gelden",
      "voorafgaand aan": "voor"
    },
    en: {
      "in order to": "to",
      "in the event that": "if",
      "in the event of": "if there is",
      "with respect to": "about",
      "with regard to": "about",
      "in respect of": "about, for",
      "in accordance with": "following, under",
      "for the purpose of": "to, for",
      "due to the fact that": "because",
      "at such time as": "when",
      "is required to": "must",
      "are required to": "must",
      "on the grounds that": "because",
      "in lieu of": "instead of",
      "by means of": "by, with",
      "subject to": "only if, depending on",
      "in excess of": "more than",
      "has the ability to": "can",
      "have the ability to": "can",
      "adhere to": "follow",
      "adheres to": "follows",
      "adhered to": "followed",
      "adhering to": "following",
      "comply with": "follow",
      "complies with": "follows",
      "complied with": "followed",
      "complying with": "following",
      "as a consequence of": "because of",
      "as per": "as in, following",
      "at the discretion of": "decided by",
      "at your earliest convenience": "as soon as you can",
      "be advised that": "(leave out)",
      "failure to": "if you do not",
      "for the duration of": "during",
      "in conjunction with": "together with",
      "in receipt of": "getting",
      "in relation to": "about",
      "in the absence of": "without",
      "not less than": "at least",
      "provided that": "only if",
      "until such time as": "until",
      "with effect from": "from",
      "with the exception of": "except"
    }
  };
  const CONDITIONS = {
    nl: /(?<![\p{L}])(als|indien|mits|tenzij|voor zover|behoudens|uitsluitend|wanneer|op voorwaarde dat|in geval van|met uitzondering van|zonder dat)(?![\p{L}])/giu,
    en: /(?<![\p{L}])(if|unless|provided(?: that)?|except|only where|subject to|in the event|on condition that|insofar as|to the extent that|solely)(?![\p{L}])/giu
  };
  const DOUBLE_NEGATIVE = {
    nl: /(?<![\p{L}])(niet (?:on(?:gebruikelijk|mogelijk|belangrijk|bekend|redelijk|aannemelijk|verstandig|begrijpelijk|gegrond|terecht|voldoende|denkbaar)e?|zonder)|geen (?:onbelangrijk|ongebruikelijk|onbekend)e|nooit geen)(?![\p{L}])/giu,
    en: /(?<![\p{L}])(not (?:un(?:common|usual|likely|reasonable|known|important|necessary|aware|limited)|without|in(?:significant|frequent)|im(?:possible|probable))|never (?:un\w+|without)|no \w+ (?:can|will|may) \w+ (?:without|unless))(?![\p{L}])/giu
  };
  const PASSIVE = {
    nl: /(?<![\p{L}])(?:wordt|worden|werd|werden)(?![\p{L}])/iu,
    en: /(?<![\p{L}])(?:am|is|are|was|were|be|been|being)\s+(?:not\s+|\p{L}+ly\s+)?(\p{L}+ed|made|given|paid|sent|taken|held|kept|told|found|shown|known|done|seen|written|chosen|withdrawn|brought|bought|sold|met|set|put|left|lost|built|dealt|borne)(?![\p{L}])/iu
  };
  // ge- or an unstressed prefix, with a participle ending
  const NL_PARTICIPLE = /^(?:\p{L}{0,8}ge\p{L}{2,}(?:d|t|en)|(?:be|ver|ont|her|er)\p{L}{3,}(?:d|t|en))$/iu;
  const NL_NOT_PARTICIPLE = /^(?:geen|geld|gebied|gezond|gebeurt|bent|betekent|verschillend|vergoedingen|behandelingen|verzekeringen|beperkingen|bedragen|berichten|gegevens|gevallen|gebouwen|gerechten|geneesmiddelen|gezinnen|gewoonten|personen|eigen|tegen|morgen|vermogen|besluiten|verzoeken|verhalen|herhalen|gemeenten|verschillen|bedrijven|bezoeken|ergernissen|gebruikt?en|geven|begrijpen|betalen|krijgen|eigendommen)$/iu;
  const NOUN_STYLE = {
    nl: /(?<![\p{L}])(?:het \p{L}{4,}en van|(?:na|bij|tot|ter|voor) (?:het |de )?(?:\p{L}{3,}ing|ontvangst|uitblijven|afsluiten|verkrijgen|gebruikmaking|overschrijding) van)(?![\p{L}])/giu,
    en: /(?<![\p{L}])(?:the )?\p{L}{4,}(?:tion|sion|ment|ance|ence) of(?![\p{L}])/giu
  };
  const KNOWN_ABBREVIATIONS = new Set(["PDF", "BSN", "EU", "NL", "TV", "USB", "BTW", "IBAN", "ID", "FAQ", "UK", "US", "USA", "VAT", "PIN", "OK", "SMS", "APP", "KM", "KG", "II", "III", "IV", "VS", "BV", "NV", "COVID"]);
  const ABBREVIATED = /(?:^|[\s(])(?:bijv|bv|blz|ca|dhr|mevr|dr|drs|mr|prof|ing|ir|nr|nrs|art|jl|incl|excl|max|min|tel|enz|etc|evt|resp|zgn|t\/m|a\.u\.b|o\.a|d\.w\.z|m\.b\.t|i\.v\.m|m\.u\.v|t\.a\.v|t\.b\.v|n\.v\.t|z\.s\.m|i\.p\.v|e\.d|e\.g|i\.e|mrs|ms|st|vs|no|sec|fig|approx|dept|inc|ltd|p|\p{Lu})\.$/iu;

  const clean = (text) => text.replace(/[\u00ad\u200b\u200c\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim();
  const words = (text) => clean(text).split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w));
  const bare = (word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

  function sentences(text) {
    const out = [];
    let from = 0;
    const t = clean(text);
    for (const m of t.matchAll(/[.!?…]+["'”’)\]]*\s+(?=["'“‘(\[]*[\p{Lu}\p{N}])/gu)) {
      const end = m.index + m[0].length;
      const part = t.slice(from, end).trim();
      if (/^\.["'”’)\]]*\s+$/.test(m[0]) && ABBREVIATED.test(t.slice(from, m.index + 1))) continue;
      out.push(part);
      from = end;
    }
    if (from < t.length) out.push(t.slice(from).trim());
    return out.filter((s) => words(s).length);
  }

  // A list of names or items written with commas isn't a hard sentence: "Kreis Aachen: Baesweiler, Herzogenrath, …"
  function isEnumeration(sentence) {
    const w = words(sentence);
    const separators = (sentence.match(/[,;•|·]/g) ?? []).length;
    if (w.length < 10 || separators < 4) return false;
    const capitals = w.slice(1).filter((x) => /^[^\p{L}]*\p{Lu}/u.test(x)).length;
    return separators / w.length >= 0.28 || capitals / w.length >= 0.6;
  }

  const STOPWORDS = {
    nl: /^(de|het|een|en|van|ik|je|u|dat|niet|is|op|te|zijn|voor|met|die|als|aan|er|maar|om|wij|we|ook|bij|naar|uw|dit|wordt|of|krijgt|kan|kunt)$/i,
    en: /^(the|and|of|to|a|in|that|is|you|it|for|on|with|as|are|this|be|or|your|we|have|not|can|will|by|from|if|an)$/i
  };
  // The language the words themselves suggest, or null when it isn't clear
  function guessLanguage(text) {
    const w = words(text).map(bare);
    const share = (lang) => w.filter((x) => STOPWORDS[lang].test(x)).length / (w.length || 1);
    const nl = share("nl");
    const en = share("en");
    if (Math.max(nl, en) < 0.12 || Math.abs(nl - en) < 0.05) return null;
    return nl > en ? "nl" : "en";
  }

  const find = (re, text) => [...text.matchAll(re)].map((m) => m[0]);

  // blocks: [{ text, item }], one per paragraph or list item. Returns the facts and signals, and the internal weight.
  function analyze(blocks, lang, options = {}) {
    const limit = options.limits?.[lang] ?? LIMITS[lang];
    const allowed = new Set((options.allow ?? []).map((w) => w.toLowerCase()));
    const signals = [];
    const add = (id, sentence, detail, amount = 1) => signals.push({ id, sentence, detail, amount });
    const all = [];
    let total = 0;
    const seen = new Set(); // a word counts once per passage, however often it returns
    for (const block of blocks) {
      for (const s of sentences(block.text)) {
        const list = words(s);
        total += list.length;
        const enumeration = isEnumeration(s);
        all.push({ text: s, words: list.length, enumeration });
        if (enumeration) continue;
        const lower = s.toLowerCase();
        if (list.length > limit) add("long-sentence", s, `${list.length} words, more than ${limit}`, 1 + (list.length - limit) / limit);
        for (const [i, raw] of list.entries()) {
          const word = bare(raw);
          const key = word.toLowerCase();
          if (seen.has(key) || allowed.has(key)) continue;
          seen.add(key);
          if (Object.hasOwn(FORMAL[lang], key)) add("formal-word", s, `"${word}": ${FORMAL[lang][key]}`);
          else if (word.length >= LONG_WORD[lang] && !/[\d@/.]/.test(word) && !(i > 0 && /^\p{Lu}/u.test(word))) add("long-word", s, `"${word}"`);
        }
        for (const [phrase, plain] of Object.entries(PHRASES[lang])) {
          if (!allowed.has(phrase) && new RegExp(`(?<![\\p{L}])${phrase}(?![\\p{L}])`, "u").test(lower)) add("formal-word", s, `"${phrase}": ${plain}`);
        }
        const conditions = find(CONDITIONS[lang], s);
        if (conditions.length > 1 && list.length > 12) add("stacked-conditions", s, conditions.map((c) => c.toLowerCase()).join(", "), conditions.length - 1);
        for (const hit of find(DOUBLE_NEGATIVE[lang], s)) add("double-negative", s, `"${hit}"`);
        for (const hit of find(NOUN_STYLE[lang], s)) add("noun-style", s, `"${hit}"`);
        if (PASSIVE[lang].test(s)) {
          const participle = lang === "en" ? PASSIVE.en.exec(s)[1] : list.map(bare).find((w) => NL_PARTICIPLE.test(w) && !NL_NOT_PARTICIPLE.test(w) && !/(ingen|heid|heden|middelen)$/i.test(w));
          if (participle) add("passive", s, `"${participle}"`);
        }
      }
    }
    const counted = all.filter((s) => !s.enumeration);
    const longest = counted.reduce((a, b) => (b.words > (a?.words ?? 0) ? b : a), null);
    const facts = {
      words: total,
      sentences: all.length,
      longestSentence: longest?.words ?? 0,
      longest: longest?.text ?? null,
      sentencesOverLimit: counted.filter((s) => s.words > limit).length,
      limit,
      lists: all.length - counted.length
    };
    const weight = signals.reduce((sum, s) => sum + WEIGHTS[s.id] * s.amount, 0) / Math.sqrt(Math.max(4, counted.length));
    return { facts, signals, weight };
  }

  // Capitals that are never written out on the page. Leads: the site's own name shows up here too.
  function abbreviations(text) {
    const found = new Map();
    for (const m of text.matchAll(/(?<![\p{L}\p{N}-])\p{Lu}[\p{Lu}\p{N}]{1,5}(?![\p{L}\p{N}])/gu)) {
      if (KNOWN_ABBREVIATIONS.has(m[0]) || !/\p{Lu}{2}/u.test(m[0])) continue;
      found.set(m[0], (found.get(m[0]) ?? 0) + 1);
    }
    return [...found].filter(([a]) => !new RegExp(`\\(${a}\\)|${a}\\s*\\([^)]{6,}\\)`, "u").test(text)).map(([abbreviation, times]) => ({ abbreviation, times }));
  }

  // A sentence that explains a term, for reusing the site's own words
  const DEFINES = {
    nl: /(noemen we|noemt men|heet(?:en)?|betekent|bedoelen we|wil zeggen|\bis (?:een|het|de|als)\b|\bzijn (?:de|kosten|alle)\b|staat voor)/i,
    en: /(is called|are called|we call|means|stands for|refers to|\bis (?:a|an|the|when)\b|\bare (?:the|costs)\b)/i
  };
  const defines = (sentence, term, lang) => sentence.toLowerCase().includes(term.toLowerCase()) && (DEFINES[lang] ?? DEFINES.en).test(sentence);

  const key = (text) => clean(text).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "");
  return { LIMITS, FORMAL, PHRASES, clean, words, sentences, isEnumeration, guessLanguage, analyze, abbreviations, defines, key };
})();

// Collects the running text of the page, grouped into passages: the text under one heading.
function plainLanguageScan(rootSelector = "body", options = {}) {
  const PL = PLAIN_LANGUAGE;
  const root = document.querySelector(rootSelector);
  if (!root) return { error: `No element matches ${rootSelector}` };
  const HEADING = "h1,h2,h3,h4,h5,h6,[role=heading]";
  const SKIP = "nav,[role=navigation],[role=menu],[role=menubar],[role=tablist],label,legend,select,textarea,input,script,style,noscript,template,svg,code,pre,[contenteditable=true],[aria-hidden=true],[role=search],[id*=cookie i],[class*=cookie-b i],#onetrust-consent-sdk";

  // Panels a user can open count as text, also while they're closed
  const panels = new Set();
  for (const b of document.querySelectorAll("[aria-controls]")) {
    if (b.getAttribute("aria-expanded") === null && b.getAttribute("role") !== "tab") continue;
    for (const id of b.getAttribute("aria-controls").split(/\s+/)) {
      const panel = id && document.getElementById(id);
      if (panel) panels.add(panel);
    }
  }
  const inPanel = (el) => {
    for (let e = el; e; e = e.parentElement) {
      if (panels.has(e) || (e.localName === "details" && !e.open)) return true;
      if (e.getAttribute("role") === "tabpanel" || e.getAttribute("hidden") === "until-found") return true;
    }
    return false;
  };
  const visible = (el) => el.checkVisibility({ visibilityProperty: true });
  const visuallyHidden = (el) => {
    for (let e = el; e && e !== root; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (r.width <= 1 && r.height <= 1 && getComputedStyle(e).position === "absolute") return true;
    }
    return false;
  };
  // A link or span with text next to it belongs to that sentence, also when CSS makes it a block
  const inSentence = (e) => /^(a|span|strong|em|b|i|u|small|mark|abbr|time|sup|sub)$/.test(e.localName) && [...e.parentElement.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
  // A button in the middle of a sentence is a term with an explanation behind it: its text belongs to the sentence
  const termButton = (el) => {
    const button = el.closest("button,[role=button]");
    const around = button?.parentElement?.closest("p,li,dd,td");
    if (!button) return null;
    return { button, inText: !!around && [...around.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) };
  };
  const blockOf = (el) => {
    let e = el;
    // A panel that opens inside a sentence is a text of its own
    while (e !== root && !panels.has(e) && e.parentElement && (/^(inline|contents|ruby)/.test(getComputedStyle(e).display) || inSentence(e))) e = e.parentElement;
    return e;
  };
  const selector = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 5; e = e.parentElement) {
      if (e.id) {
        parts.unshift(`#${CSS.escape(e.id)}`);
        break;
      }
      const same = [...(e.parentElement?.children ?? [])].filter((s) => s.localName === e.localName);
      parts.unshift(e.localName + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ""));
    }
    return parts.join(" > ");
  };

  const passages = [];
  let current = null;
  let heading = null;
  let hiddenWords = 0;
  const terms = new Set();
  const start = (el) => {
    heading = el;
    current = { heading: el ? PL.clean(el.textContent) : null, level: el ? Number(el.getAttribute("aria-level") ?? el.localName[1]) || 2 : null, blocks: new Map(), expect: el?.closest("[data-expect]")?.dataset.expect ?? null };
    passages.push(current);
  };
  start(null);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 1) {
      if (node.localName === "br" && current.last?.el.contains(node)) current.last.text += "\u2028";
      continue;
    }
    const parent = node.parentElement;
    if (!node.data.trim()) {
      if (current.last && current.last.el.contains(node)) current.last.text += " ";
      continue;
    }
    const h = parent.closest(HEADING);
    if (h && root.contains(h)) {
      if (h !== heading && (visible(h) || inPanel(h))) start(h);
      continue;
    }
    if (parent.closest(SKIP)) continue;
    const term = termButton(parent);
    if (term && !term.inText) continue;
    if (term) terms.add(PL.clean(term.button.textContent));
    const collapsed = !visible(parent);
    if (collapsed && !inPanel(parent)) {
      hiddenWords += PL.words(node.data).length;
      continue;
    }
    if (!collapsed && visuallyHidden(parent)) continue;
    const el = blockOf(parent);
    let block = current.blocks.get(el);
    if (!block) current.blocks.set(el, (block = { el, text: "", link: 0, collapsed }));
    block.text += node.data;
    if (parent.closest("a")) block.link += node.data.trim().length;
    current.last = block;
  }

  const result = [];
  const unchecked = {};
  let pageText = "";
  for (const p of passages) {
    const blocks = [...p.blocks.values()]
      // A line break before a capital or a number starts a new line of text; elsewhere it's only layout
      .flatMap((b) => b.text.split(/\s*\u2028\s*(?=["'“‘(]*[\p{Lu}\p{N}])/u).map((text) => ({ ...b, text: PL.clean(text) })))
      .filter((b) => {
        const n = PL.words(b.text).length;
        const ends = /[.!?…:]["'”’)]*$/.test(b.text);
        return n >= (ends ? 3 : 5) && b.link / b.text.length < 0.6;
      });
    if (!blocks.length) continue;
    const text = blocks.map((b) => b.text).join("\n");
    pageText += `${p.heading ?? ""}\n${text}\n`;
    const count = PL.words(text).length;
    if (count < 8) continue;
    const declared = (blocks[0].el.closest("[lang]")?.getAttribute("lang") ?? "").toLowerCase().split("-")[0] || null;
    const guessed = PL.guessLanguage(text);
    // A longer text without the common words of either language is something else, such as placeholder text
    const lang = guessed ?? (count >= 40 && /^(nl|en)$/.test(declared ?? "") ? "unknown" : declared);
    const entry = { heading: p.heading, level: p.level, selector: selector(blocks[0].el), lang, text, collapsed: blocks.every((b) => b.collapsed), footer: !!blocks[0].el.closest("footer,[role=contentinfo]") };
    if (p.expect !== null) entry.expect = p.expect;
    if (guessed && declared && guessed !== declared) entry.languageMismatch = `lang says ${declared}, the words look ${guessed}`;
    if (!Object.hasOwn(PL.LIMITS, lang ?? "")) {
      unchecked[lang ?? "unknown"] = (unchecked[lang ?? "unknown"] ?? 0) + count;
      continue;
    }
    result.push(Object.assign(entry, PL.analyze(blocks.map((b) => ({ text: b.text })), lang, options)));
  }

  // What may already make the page easier. Leads: only reading it shows whether it explains this text.
  const label = (el) => PL.clean(el.getAttribute("aria-label") || el.getAttribute("alt") || el.textContent || el.getAttribute("title") || "").slice(0, 120);
  const outside = (el) => !el.closest("nav,header,footer,[role=navigation]");
  const match = (sel, re) => [...root.querySelectorAll(sel)].filter((el) => re.test(label(el))).map(label);
  const alternatives = {
    explainedTerms: [...terms].filter(Boolean),
    summary: match("h1,h2,h3,h4,h5,h6,summary,a,button", /samenvatting|samengevat|in het kort|kort uitgelegd|in 't kort|\bsummary\b|in short|at a glance|key points|in brief/i),
    easier: match("a,button,h1,h2,h3,h4", /makkelijk(er)? (lezen|versie|taal)|eenvoudige (versie|taal|uitleg)|makkelijke (versie|taal|uitleg)|simpele uitleg|easy[ -]?read|plain (english|language)|easier version/i),
    spoken: [...match("a,button,[class*=readspeaker i],[id*=readspeaker i]", /voorlezen|lees voor|laat voorlezen|luister|read ?speaker|listen|read aloud/i), ...[...root.querySelectorAll("audio")].map(() => "audio element")],
    signLanguage: match("a,button,h1,h2,h3,h4,video,iframe", /gebarentaal|\bNGT\b|sign language|\bBSL\b|\bASL\b/i),
    video: [...root.querySelectorAll("video,iframe[src*=youtube],iframe[src*=vimeo]")].filter(outside).map((el) => label(el) || "video without a name"),
    images: [...root.querySelectorAll("img[alt]")].filter((el) => outside(el) && el.alt.trim() && el.getBoundingClientRect().width > 150).map((el) => el.alt.trim().slice(0, 120))
  };
  const files = [...new Set([...root.querySelectorAll("a[href]")].filter((a) => /\.(pdf|docx?|odt)($|[?#])/i.test(a.href)).map((a) => a.href))];
  return { url: location.href, title: document.title, lang: document.documentElement.lang || null, passages: result, abbreviations: PL.abbreviations(pageText), alternatives, files, unchecked, hiddenWords };
}
