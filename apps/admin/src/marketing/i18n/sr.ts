import { featurePageRoutes } from "@/marketing/lib/feature-pages"
import type { LandingMessages } from "@/marketing/i18n/types"

export const sr = {
  common: {
    home: "Početna",
    tryFree: "Isprobajte besplatno",
    viewPricing: "Pogledajte cene",
    seePricing: "Pogledajte cene",
    startFree: "Počnite besplatno",
    contactUs: "Kontaktirajte nas",
    noCreditCard: "Bez platne kartice",
    cancelAnytime: "Otkažite kad god želite",
    noCreditCardCancelAnytime:
      "Bez platne kartice. Otkažite kad god želite.",
    commonQuestions: "Česta pitanja",
    relatedResources: "Povezani resursi",
    featured: "Izdvojeno",
    latestBlogPosts: "Najnoviji članci",
    productResources: "Resursi o proizvodu",
    readComparison: "Pročitajte poređenje",
    viewSolution: "Pogledajte rešenje",
    seeFullFeatureList: "Pogledajte sve funkcije",
  },
  setupPrompts: {
    title: "Neka vaš AI asistent sve podesi",
    intro:
      "Kopirajte prompt i nalepite ga u svog asistenta. Pročitaće našu dokumentaciju, pokazati vam plan i stati kada mu zatrebate.",
    copy: "Kopiraj prompt",
    copied: "Kopirano",
    blocked: "Pregledač je blokirao kopiranje. Kopirajte prompt odavde:",
  },
  routes: {
    ...featurePageRoutes("sr"),
    "/": {
      title: "AI recepcioner za mala preduzeća | Digital Construct",
      description:
        "Digital Construct se javlja na pozive Vaše firme 24/7, zakazuje termine u Vaš kalendar i preusmerava hitne pozive Vašem timu. Otvoren kod, uz besplatan paket.",
    },
    "/features/": {
      title: "Funkcije AI recepcionera za pozive, termine i obaveštenja",
      description:
        "Upoznajte funkcije CallCenter-a za javljanje na telefon, zakazivanje termina, preusmeravanje poziva, obaveštenja za vlasnika i rezimee poziva.",
    },
    "/pricing/": {
      title: "Cene AI recepcionera za mala preduzeća",
      description:
        "Uporedite Digital Construct pakete Free, Starter, Pro i Enterprise: minuti razgovora, godišnja naplata, SMS obaveštenja i cene dodatne potrošnje.",
    },
    "/pricing/self-hosted/": {
      title: "Cene AI recepcionera za samostalno hostovanje | Digital Construct",
      description:
        "Hostujte Digital Construct AI recepcionera sami i besplatno, sa svim funkcijama, ili dodajte Premium ili Enterprise podršku putem e-pošte ili Slacka.",
    },
    "/solutions/": {
      title: "Rešenja sa AI recepcionerom | Digital Construct",
      description:
        "Pronađite Digital Construct AI recepcionera za javljanje na pozive, zakazivanje, pozive van radnog vremena, kućne usluge, stomatološke ordinacije, salone ili samostalno hostovanje.",
    },
    "/solutions/ai-phone-answering/": {
      title: "AI javljanje na telefon za mala preduzeća | Digital Construct",
      description:
        "Javljajte se na poslovne pozive 24/7 uz Digital Construct. Proverite pozivaoce, zabeležite podatke, zakažite termine i preusmerite hitne pozive pravoj osobi.",
    },
    "/solutions/ai-appointment-scheduler/": {
      title: "AI zakazivanje termina i javljanje na pozive | Digital Construct",
      description:
        "Digital Construct se javlja na telefon i zakazuje termine tokom poziva. Beleži podatke pozivalaca, šalje potvrde i preusmerava hitne zahteve.",
    },
    "/solutions/ai-receptionist-for-home-services/": {
      title: "AI javljanje na pozive za kućne usluge | Digital Construct",
      description:
        "Digital Construct je AI servis za javljanje na pozive za timove kućnih usluga. Prima pozive za klimatizaciju, vodoinstalacije, struju, krovove i baštu dok su ekipe na terenu.",
    },
    "/missed-call-revenue-calculator/": {
      title: "Kalkulator prihoda izgubljenog zbog propuštenih poziva",
      description:
        "Procenite nedeljni, mesečni i godišnji prihod koji gubite zbog propuštenih poziva i koliko biste mogli da vratite uz recepcionera 24/7.",
    },
    "/blog/": {
      title: "Digital Construct blog i novosti o proizvodu",
      description:
        "Novosti o CallCenter-u i praktični vodiči o AI recepcionerima, javljanju na telefon, zakazivanju termina i automatizaciji poziva za mala preduzeća.",
    },
    "/changelog/": {
      title: "Dnevnik izmena Digital Construct AI recepcionera",
      description:
        "Pratite Digital Construct izdanja: poboljšanja AI recepcionera, izmene kontrolne table, integracije za zakazivanje i telefoniju i nove tokove rada.",
    },
    "/docs/api/": {
      title: "Dokumentacija javnog Digital Construct API-ja",
      description:
        "Pregledajte javne Digital Construct endpointe, OpenAPI metapodatke, status servisa, JSON-LD grafove, RSS, Markdown resurse i dokumentaciju za integracije.",
    },
    "/privacy/": {
      title: "Politika privatnosti - Digital Construct",
      description:
        "Politika privatnosti CallCenter-a: podaci o pozivima, SMS porukama, saglasnostima, terminima, nalozima, naplati, analitici i podršci.",
    },
    "/cookie-policy/": {
      title: "Politika kolačića - Digital Construct",
      description:
        "Politika kolačića CallCenter-a: neophodni kolačići, skladištenje analitike, podešavanja pregledača i podešavanja kolačića.",
    },
    "/terms/": {
      title: "Uslovi korišćenja - Digital Construct",
      description:
        "Uslovi korišćenja CallCenter-a, platforme sa AI recepcionerom za pozive, SMS obaveštenja, zakazivanje termina i preusmeravanje poziva.",
    },
    "/search/": {
      title: "Pretraga - Digital Construct",
      description:
        "Pretražite Digital Construct stranice, članke sa bloga, resurse o proizvodu, cene i javnu dokumentaciju za AI agente.",
    },
    "/features/mcp/": {
      title: "MCP server za AI recepcionera za Claude i ChatGPT | Digital Construct",
      description:
        "Povežite Claude, ChatGPT, Cursor ili VS Code sa Digital Construct MCP serverom za AI recepcionera. Pregledajte pozive, zakazujte i menjajte kontakte i radno vreme.",
    },
    "/white-label/": {
      title: "White-label AI recepcioner otvorenog koda | Digital Construct",
      description:
        "Prodajte white-label AI recepcionera pod brendom i domenom svoje agencije. Naplaćujte klijentima preko svog Stripe-a i počnite besplatno.",
    },
    "/affiliate-program/": {
      title: "Digital Construct program preporuka | 20% provizije",
      description:
        "Preporučite hostovane Digital Construct pakete i zaradite 20% njihovih uplata tokom 12 meseci. Preporučeni klijenti štede 5% pri registraciji. Mesečne isplate preko PayPal-a.",
    },
    "/404/": {
      title: "Stranica nije pronađena - Digital Construct",
      description:
        "Nismo pronašli Digital Construct stranicu koju ste tražili. Pretražite sajt ili se vratite na početnu stranicu.",
    },
  },
} satisfies LandingMessages
