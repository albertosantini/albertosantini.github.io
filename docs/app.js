import { marked } from "./assets/vendor/marked.esm.js";

const HOME_FILE = "content/texts/README.md";
const SITE_TITLE = "Alberto Santini";
const HOME_PAGE_SIZE = 8;
const SECTION_LABELS = {
    Me: "Scritti da me",
    AI: "Esperimenti con AI"
};
const SECTION_IDS = {
    Me: "scritti-da-me",
    AI: "esperimenti-con-ai"
};
const KIND_LABELS = {
    poetry: "Poesia",
    story: "Racconto",
    sport: "Sport"
};
const PUBLICATION_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M6 10V2m0 0L3 5m3-3 3 3" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CREATION_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M6 1.5 7.2 4.8 10.5 6 7.2 7.2 6 10.5 4.8 7.2 1.5 6 4.8 4.8Z" fill="currentColor"/></svg>';
const DATE_FORMATTER = new Intl.DateTimeFormat("it-IT", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/Rome"
});
let entries = [];
let currentFile = HOME_FILE;
const homeSectionOffsets = {};
/** @type {Map<string, Promise<string>>} */
const markdownCache = new Map();

const content = document.getElementById("content");
const pager = /** @type {HTMLElement} */ (document.querySelector(".pager"));
const previousLink = document.getElementById("previousLink");
const nextLink = document.getElementById("nextLink");
const previousText = document.getElementById("previousText");
const nextText = document.getElementById("nextText");
const siteFooter = document.getElementById("siteFooter");

marked.setOptions({
    gfm: true,
    breaks: false
});

initEvents();
boot();

function initEvents() {
    window.addEventListener("popstate", () => {
        if (fileFromPath(location.pathname) !== currentFile) {
            renderRoute({ moveFocus: true });
        }
    });

    document.addEventListener("click", (event) => {
        if (!(event.target instanceof Element)) {
            return;
        }

        const link = event.target.closest("a");

        const homeControl = /** @type {HTMLButtonElement | null} */ (
            event.target.closest("button[data-home-offset]")
        );
        if (homeControl && currentFile === HOME_FILE) {
            const section = homeControl.dataset.homeSection || "Me";
            homeSectionOffsets[section] = Number(homeControl.dataset.homeOffset);
            const homeIndex = content.querySelector(".home-index");
            if (homeIndex) {
                homeIndex.outerHTML = renderHomeIndex();
            }
            return;
        }

        if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }

        const href = link.getAttribute("href");
        const file = href && fileFromHref(href);
        if (file) {
            event.preventDefault();
            navigateTo(file);
        }
    });
}

async function boot() {
    content.innerHTML = '<p class="loading">Caricamento…</p>';

    try {
        entries = orderEntries(await fetchJson("texts.json"));
        await renderRoute();
    } catch {
        showError("Non riesco a caricare l’indice dei testi.");
    }
}

function orderEntries(sourceEntries) {
    const homeEntry = sourceEntries.find((entry) => entry.file === HOME_FILE);
    const contentEntries = sourceEntries
        .filter((entry) => entry.file !== HOME_FILE)
        .sort(compareEntries);

    return homeEntry ? [homeEntry, ...contentEntries] : contentEntries;
}

function compareEntries(first, second) {
    const creationDifference = new Date(second.createdAt).getTime()
        - new Date(first.createdAt).getTime();

    return creationDifference || first.file.localeCompare(second.file);
}

async function renderRoute({ moveFocus = false } = {}) {
    const routeFile = fileFromPath(location.pathname);
    const known = routeFile && (
        routeFile === HOME_FILE
        || entries.some((entry) => entry.file === routeFile)
    );

    if (!known) {
        window.history.replaceState(null, "", routeForFile(HOME_FILE));
    }

    currentFile = known ? routeFile : HOME_FILE;
    const requestedFile = currentFile;
    content.setAttribute("aria-busy", "true");

    try {
        const markdown = await loadMarkdown(requestedFile);

        if (currentFile !== requestedFile) {
            return;
        }

        if (requestedFile === HOME_FILE) {
            revealLinkedCollection();
        }

        let html = marked.parse(markdown);
        html = requestedFile === HOME_FILE
            ? `${html}${renderHomeIndex()}`
            : `${renderPageHeader(requestedFile)}${html}`;

        content.innerHTML = html;
        const kind = entries.find((entry) => entry.file === requestedFile)?.kind;
        content.classList.toggle("is-home", requestedFile === HOME_FILE);
        content.classList.toggle("is-story", kind === "story");
        content.classList.toggle("is-poetry", kind === "poetry");
        if (kind === "poetry") {
            wrapPoetryVerses();
        }
        updateFooter();
        setPager();
        rewriteMarkdownLinks();
        document.title = requestedFile === HOME_FILE
            ? pageTitle(requestedFile)
            : `${pageTitle(requestedFile)} | ${SITE_TITLE}`;
        const target = requestedFile === HOME_FILE
            ? document.getElementById(location.hash.slice(1))
            : null;
        if (target && content.contains(target)) {
            target.focus({ preventScroll: true });
            target.scrollIntoView();
        } else {
            resetViewport(moveFocus);
        }
    } catch {
        if (currentFile === requestedFile) {
            showError(`Non riesco a caricare ${requestedFile}.`);
        }
    } finally {
        if (currentFile === requestedFile) {
            content.removeAttribute("aria-busy");
        }
    }
}

function wrapPoetryVerses() {
    for (const stanza of content.querySelectorAll("p:has(> br)")) {
        let verse = null;
        for (const node of Array.from(stanza.childNodes)) {
            if (node.nodeName === "BR") {
                verse = null;
            } else {
                if (!verse) {
                    verse = document.createElement("span");
                    verse.className = "poetry-verse";
                    stanza.insertBefore(verse, node);
                }
                verse.append(node);
            }
        }
    }
}

function focusPageHeading() {
    const heading = /** @type {HTMLElement | null} */ (content.querySelector("h1"));

    if (!heading) {
        content.focus({ preventScroll: true });
        return;
    }

    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
}

function resetViewport(moveFocus) {
    const finish = () => {
        if (moveFocus) {
            focusPageHeading();
        }
    };

    if (window.scrollY === 0) {
        finish();
        return;
    }

    window.requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: "auto" });
        finish();
    });
}

async function loadMarkdown(file) {
    const url = contentUrl(file);
    let markdownPromise = markdownCache.get(url);

    if (!markdownPromise) {
        markdownPromise = fetchText(url);
        markdownCache.set(url, markdownPromise);
    }

    try {
        return await markdownPromise;
    } catch (error) {
        markdownCache.delete(url);
        throw error;
    }
}

async function fetchText(path) {
    const response = await fetch(path);

    if (!response.ok) {
        throw new Error(`Impossibile caricare ${path}`);
    }

    return response.text();
}

function contentUrl(file) {
    const entry = entries.find((item) => item.file === file);
    const path = sitePath(file);

    return !entry || typeof entry.mark !== "number"
        ? path
        : `${path}?v=${encodeURIComponent(entry.mark)}`;
}

async function fetchJson(path) {
    const response = await fetch(sitePath(path));

    if (!response.ok) {
        throw new Error(`Impossibile caricare ${path}`);
    }

    return response.json();
}

function fileFromPath(pathname) {
    if (pathname === "/" || pathname === "/index.html") {
        return HOME_FILE;
    }

    const match = pathname.match(/^\/t\/([^/]+)\/?$/);
    if (!match) {
        return null;
    }

    try {
        return `content/texts/${decodeURIComponent(match[1])}.md`;
    } catch {
        return null;
    }
}

function fileFromHref(href) {
    if (href.endsWith(".md")) {
        return href;
    }

    if (href === "/" || href === "/index.html") {
        return HOME_FILE;
    }

    if (href.startsWith("/t/")) {
        return fileFromPath(href);
    }

    return null;
}

function routeForFile(file) {
    return file === HOME_FILE
        ? "/"
        : `/t/${encodeURIComponent(file.replace(/^content\/texts\//, "").replace(/\.md$/, ""))}/`;
}

function navigateTo(file) {
    window.history.pushState(null, "", routeForFile(file));
    renderRoute({ moveFocus: true });
}

function sitePath(path) {
    return `/${path.replace(/^\//, "")}`;
}

function setPager() {
    pager.hidden = currentFile === HOME_FILE;

    const current = entries.find((entry) => entry.file === currentFile);
    const sectionEntries = current && current.file !== HOME_FILE
        ? entries.filter((entry) => (
            entry.file !== HOME_FILE
            && (entry.section || "Me") === (current.section || "Me")
        ))
        : [];
    const index = sectionEntries.indexOf(current);
    const newer = index > 0 ? sectionEntries[index - 1] : null;
    const older = index >= 0 && index < sectionEntries.length - 1 ? sectionEntries[index + 1] : null;

    updatePagerLink(previousLink, previousText, newer);
    updatePagerLink(nextLink, nextText, older);
}

function updateFooter() {
    const entry = entries.find((item) => item.file === currentFile);

    if (currentFile === HOME_FILE) {
        siteFooter.textContent = "AI per il sito e la grafica.";
    } else if (entry && entry.section === "AI") {
        siteFooter.textContent = "Generato con AI, rivisto da me.";
    } else {
        siteFooter.textContent = "Scritto da me, AI solo per i refusi.";
    }

    siteFooter.hidden = false;
}

function updatePagerLink(link, label, entry) {
    if (!entry) {
        link.setAttribute("aria-disabled", "true");
        link.href = "/";
        label.textContent = "";
        return;
    }

    link.removeAttribute("aria-disabled");
    link.href = routeForFile(entry.file);
    label.textContent = entry.title;
}

function pageTitle(file) {
    const entry = entries.find((item) => item.file === file);

    return entry ? entry.title : SITE_TITLE;
}

function renderPageHeader(file) {
    const entry = entries.find((item) => item.file === file);
    const publication = entry && entry.section === "AI" ? entry : null;
    const collection = publication?.collection
        ? `<a class="page-collection" href="/#${collectionId(publication.collection)}">${escapeHtml(publication.collection)}</a>`
        : entry?.collection
            ? `<span class="page-collection">${escapeHtml(entry.collection)}</span>`
            : "";
    const formattedPublishedAt = publication ? formatDate(publication.publishedAt) : "";
    const formattedCreatedAt = publication ? formatDate(publication.createdAt) : "";
    const publicationDetails = formattedPublishedAt
        ? `<p class="page-updated"><span class="page-updated-group"><span class="page-updated-item page-updated-publication"><span class="page-updated-symbol" aria-hidden="true" title="Data di pubblicazione">${PUBLICATION_ICON}</span><time datetime="${escapeHtml(publication.publishedAt)}" aria-label="Data di pubblicazione: ${escapeHtml(formattedPublishedAt)}" title="Data di pubblicazione">${escapeHtml(formattedPublishedAt)}</time>, <span class="page-updated-version" aria-label="Versione ${escapeHtml(publication.mark)}" title="Versione">Mk ${escapeHtml(publication.mark)}</span></span></span><span class="page-updated-item page-updated-creation"><span class="page-updated-symbol" aria-hidden="true" title="Data di creazione">${CREATION_ICON}</span><time datetime="${escapeHtml(publication.createdAt)}" aria-label="Data di creazione: ${escapeHtml(formattedCreatedAt)}" title="Data di creazione">${escapeHtml(formattedCreatedAt)}</time></span></p>`
        : "";

    const headerClass = publication ? "page-header page-header-publication" : "page-header";

    return `<header class="${headerClass}"><div><h1>${escapeHtml(pageTitle(file))}</h1>${collection}${publicationDetails}</div><a class="page-home-link" href="/" aria-label="Torna all&#39;indice dei testi">Indice</a></header>`;
}

function collectionId(collection) {
    return collection.normalize("NFD")
        .replace(/\p{Mark}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

function revealLinkedCollection() {
    const fragment = location.hash.slice(1);
    const index = entries.filter((entry) => entry.section === "AI")
        .findIndex((entry) => entry.collection && collectionId(entry.collection) === fragment);

    if (index >= 0) {
        homeSectionOffsets.AI = Math.floor(index / HOME_PAGE_SIZE) * HOME_PAGE_SIZE;
    }
}

function renderHomeIndex() {
    const sections = {};

    entries.forEach((entry) => {
        if (entry.file === HOME_FILE) {
            return;
        }

        const section = entry.section || "Me";
        sections[section] = sections[section] || [];
        sections[section].push(entry);
    });

    const sectionOrder = ["Me", "AI"].filter((section) => sections[section]);
    const renderedSections = sectionOrder.map((section) => {
        const sectionLabel = SECTION_LABELS[section] || section;
        const sectionOffset = homeSectionOffsets[section] || 0;
        const sectionEntries = sections[section].slice(
            sectionOffset,
            sectionOffset + HOME_PAGE_SIZE
        );
        const list = section === "AI" ? renderCollections(sectionEntries) : renderHomeList(sectionEntries);

        const aiClass = section === "AI" ? " home-index-ai" : "";
        const controls = renderHomeControls(section, sections[section].length, sectionOffset);
        return `<section class="home-index-column${aiClass}" aria-labelledby="${SECTION_IDS[section]}"><h2 id="${SECTION_IDS[section]}" tabindex="-1">${escapeHtml(sectionLabel)}</h2>${list}${controls}</section>`;
    }).join("");

    return `<section class="home-index" aria-label="Testi"><div class="home-index-columns">${renderedSections}</div></section>`;
}

function renderHomeList(sectionEntries) {
    const items = sectionEntries.map((entry) => {
        const year = entry.createdAt.slice(0, 4);
        const details = entry.section === "Me"
            ? [KIND_LABELS[entry.kind], entry.collection].filter(Boolean).join(" · ")
            : "";
        const subtitle = details
            ? `<span class="home-index-subtitle">${escapeHtml(details)}</span>`
            : "";

        return `<li><a href="${routeForFile(entry.file)}"><span class="home-index-title"><span class="home-index-title-text">${escapeHtml(entry.title)}</span>${subtitle}</span><span class="home-index-year">${escapeHtml(year)}</span></a></li>`;
    });

    return `<ul class="home-index-list">${items.join("")}</ul>`;
}

function renderCollections(sectionEntries) {
    const groups = [];
    sectionEntries.forEach((entry) => {
        const group = groups.at(-1);
        if (group && group.name === entry.collection) {
            group.entries.push(entry);
        } else {
            groups.push({ name: entry.collection, entries: [entry] });
        }
    });

    const linked = new Set();
    return groups.map((group) => {
        const list = renderHomeList(group.entries);
        if (!group.name) {
            return list;
        }

        const id = collectionId(group.name);
        const firstGroup = !linked.has(id);
        linked.add(id);
        return `<div class="home-collection"><h3${firstGroup ? ` id="${id}" tabindex="-1"` : ""}>${escapeHtml(group.name)}</h3>${list}</div>`;
    }).join("");
}

function renderHomeControls(section, total, offset) {
    if (total <= HOME_PAGE_SIZE) {
        return "";
    }

    const start = offset + 1;
    const end = Math.min(offset + HOME_PAGE_SIZE, total);
    const previousOffset = Math.max(0, offset - HOME_PAGE_SIZE);
    const nextOffset = Math.min(
        Math.floor((total - 1) / HOME_PAGE_SIZE) * HOME_PAGE_SIZE,
        offset + HOME_PAGE_SIZE
    );
    const previousDisabled = offset === 0 ? " disabled" : "";
    const nextDisabled = offset >= nextOffset ? " disabled" : "";

    return `<nav class="home-index-pager" aria-label="Navigazione di ${escapeHtml(SECTION_LABELS[section] || section)}"><button type="button" class="home-index-control" data-home-section="${escapeHtml(section)}" data-home-offset="${previousOffset}" aria-label="Scritti più recenti"${previousDisabled}>↑</button><span aria-live="polite">${start}–${end} di ${total}</span><button type="button" class="home-index-control" data-home-section="${escapeHtml(section)}" data-home-offset="${nextOffset}" aria-label="Scritti meno recenti"${nextDisabled}>↓</button></nav>`;
}

function rewriteMarkdownLinks() {
    content.querySelectorAll('a[href$=".md"]').forEach((link) => {
        if (link instanceof HTMLAnchorElement) {
            link.href = routeForFile(link.getAttribute("href"));
        }
    });
}

function formatDate(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return DATE_FORMATTER.format(date);
}

function showError(message) {
    content.innerHTML = `<p class="error">${escapeHtml(message)}</p>`;
    content.classList.remove("is-home", "is-story");
    pager.hidden = true;
    siteFooter.hidden = true;
    document.title = SITE_TITLE;
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
