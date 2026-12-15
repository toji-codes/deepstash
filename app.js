/* ==========================================================================
   KHANGS BOOKSHELF — Dynamische Logik für window.BOOKS_DATA
   Erweitert sich automatisch, sobald neue Bücher/Kapitel/Lehren in data.js
   hinzugefügt werden.
   ========================================================================== */

(function () {
  "use strict";

  const BOOKS_DATA = Array.isArray(window.BOOKS_DATA) ? window.BOOKS_DATA : [];

  const STORAGE_KEYS = {
    BOOKMARKS: "khangs_bookshelf_bookmarks_v2",
    VIEW_COUNTS: "khangs_bookshelf_view_counts_v2",
    LAST_LESSON: "khangs_bookshelf_last_lesson_v2"
  };

  // Antike Farb-Paletten für automatische Buchrücken (funktioniert für beliebig viele neue Bücher)
  const ANTIQUE_SPINE_PALETTES = [
    "linear-gradient(155deg, #3b3228 0%, #231d17 100%)", // Dunkle Bronze / Kohle
    "linear-gradient(155deg, #4b5842 0%, #2f3829 100%)", // Olivenhain / Lorbeer
    "linear-gradient(155deg, #6e3b2e 0%, #46231a 100%)", // Attisches Terrakotta
    "linear-gradient(155deg, #2d3e4e 0%, #1b2631 100%)", // Ägäisches Tiefblau
    "linear-gradient(155deg, #5d4732 0%, #3a2b1d 100%)", // Antikes Leder / Ocker
    "linear-gradient(155deg, #4a3548 0%, #2c1e2b 100%)"  // Kaiserpurpur (Marcus Aurelius)
  ];

  // Alle Lehren dynamisch aus window.BOOKS_DATA flach indizieren
  const ALL_LESSONS = [];
  const LESSON_MAP = new Map();
  const BOOK_MAP = new Map();

  BOOKS_DATA.forEach((book, bookIndex) => {
    if (!book || !book.id) return;
    BOOK_MAP.set(book.id, { ...book, _index: bookIndex });

    const chapters = Array.isArray(book.chapters) ? book.chapters : [];
    chapters.forEach((chapter, chIndex) => {
      const lessons = Array.isArray(chapter.lessons) ? chapter.lessons : [];
      lessons.forEach((lesson, lessonIndex) => {
        if (!lesson || !lesson.id) return;
        const enriched = {
          ...lesson,
          bookId: book.id,
          bookTitle: book.title || "Unbekanntes Werk",
          bookAuthor: book.author || "",
          bookCategory: book.category || "Allgemein",
          chapterId: chapter.id || `${book.id}-ch-${chIndex + 1}`,
          chapterTitle: chapter.title || lesson.chapter || "Kernlehren",
          _order: lessonIndex
        };
        ALL_LESSONS.push(enriched);
        LESSON_MAP.set(lesson.id, enriched);
      });
    });
  });

  // App State
  const state = {
    activeTab: "home",
    currentHomeLessonId: null,
    bookmarks: loadBookmarks(),
    viewCounts: loadViewCounts(),
    librarySearch: "",
    libraryRoute: {
      mode: "books", // "books" | "book-detail" | "lesson-detail"
      bookId: null,
      lessonId: null
    },
    bookmarksRoute: {
      mode: "list", // "list" | "lesson-detail"
      lessonId: null
    }
  };

  // ========================================================================
  // LocalStorage Helpers
  // ========================================================================
  function loadBookmarks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.BOOKMARKS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveBookmarks() {
    localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(state.bookmarks));
    updateBookmarkBadge();
  }

  function loadViewCounts() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.VIEW_COUNTS);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveViewCounts() {
    localStorage.setItem(STORAGE_KEYS.VIEW_COUNTS, JSON.stringify(state.viewCounts));
  }

  function getViewCount(lessonId) {
    return Number(state.viewCounts[lessonId] || 0);
  }

  function incrementViewCount(lessonId) {
    state.viewCounts[lessonId] = getViewCount(lessonId) + 1;
    saveViewCounts();
    localStorage.setItem(STORAGE_KEYS.LAST_LESSON, lessonId);
  }

  function isBookmarked(lessonId) {
    return state.bookmarks.includes(lessonId);
  }

  function toggleBookmark(lessonId) {
    if (isBookmarked(lessonId)) {
      state.bookmarks = state.bookmarks.filter((id) => id !== lessonId);
      showToast("Aus dem Codex entfernt");
    } else {
      state.bookmarks = [lessonId, ...state.bookmarks];
      showToast("Im Codex verewigt");
    }
    saveBookmarks();
    renderCurrentView();
  }

  // ========================================================================
  // Gewichtete Randomisierung (Spaced-Repetition-Prinzip)
  // ========================================================================
  function pickWeightedRandomLesson(excludeId = null) {
    if (ALL_LESSONS.length === 0) return null;
    if (ALL_LESSONS.length === 1) return ALL_LESSONS[0];

    const candidates = excludeId
      ? ALL_LESSONS.filter((l) => l.id !== excludeId)
      : [...ALL_LESSONS];

    const minViews = Math.min(...candidates.map((l) => getViewCount(l.id)));

    const weighted = candidates.map((lesson) => {
      const views = getViewCount(lesson.id);
      const diff = views - minViews;
      const minBoost = diff === 0 ? 4 : 1;
      const weight = minBoost / Math.pow(1 + diff, 2.5);
      return { lesson, weight };
    });

    const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
    let threshold = Math.random() * totalWeight;

    for (const item of weighted) {
      threshold -= item.weight;
      if (threshold <= 0) {
        return item.lesson;
      }
    }

    return weighted[weighted.length - 1].lesson;
  }

  // ========================================================================
  // Text- & HTML-Formatierung (unterstützt 

 Absätze & **Fettschrift**)
  // ========================================================================
  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRichTextBlocks(rawText) {
    if (!rawText || typeof rawText !== "string") return "";
    const blocks = rawText
      .split(/
{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    return blocks
      .map((block) => {
        let safe = escapeHtml(block);
        // **fett** in <strong> umwandeln
        safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        // Einzelne Zeilenumbrüche innerhalb eines Absatzes erhalten
        safe = safe.replace(/
/g, "<br>");
        return `<p>${safe}</p>`;
      })
      .join("");
  }

  function toRomanNumeral(num) {
    const map = [
      [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
      [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
      [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]
    ];
    let n = Math.max(1, Number(num) || 1);
    let result = "";
    for (const [val, sym] of map) {
      while (n >= val) {
        result += sym;
        n -= val;
      }
    }
    return result;
  }

  function getBookInitials(title) {
    const words = String(title || "LIB")
      .replace(/[^a-zA-ZÀ-ÿ0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return "LIB";
    if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
    return words
      .slice(0, 3)
      .map((w) => w[0])
      .join("")
      .toUpperCase();
  }

  function bookmarkIconSvg(filled) {
    return filled
      ? `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path></svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path></svg>`;
  }

  function renderBookSpineHtml(book, index) {
    const gradient = ANTIQUE_SPINE_PALETTES[index % ANTIQUE_SPINE_PALETTES.length];
    const roman = toRomanNumeral(index + 1);
    const monogram = escapeHtml(getBookInitials(book.title));

    return `
      <div class="book-cover-box" style="background: ${gradient};" aria-hidden="true">
        <span class="book-cover-roman">LIBER ${roman}</span>
        <span class="book-cover-monogram">${monogram}</span>
        <span class="book-cover-ornament">❦</span>
      </div>
    `;
  }

  // ========================================================================
  // Einzelne Lehre als antike Steintafel rendern
  // ========================================================================
  function renderLessonCardHtml(lesson) {
    if (!lesson) {
      return `
        <div class="empty-state">
          <h3>Keine Inschrift gefunden</h3>
          <p>Füge neue Bücher und Lehren in deiner <code>data.js</code> hinzu.</p>
        </div>
      `;
    }

    const saved = isBookmarked(lesson.id);
    const views = getViewCount(lesson.id);

    // Prüfen, ob takeaway sich inhaltlich vom Titel unterscheidet
    const cleanTitle = String(lesson.title || "").trim();
    const cleanTakeaway = String(lesson.takeaway || "").trim();
    const showSeparateTakeaway =
      cleanTakeaway.length > 0 &&
      cleanTakeaway.toLowerCase() !== cleanTitle.toLowerCase();

    const bodyHtml = formatRichTextBlocks(lesson.text || "");
    const exampleHtml =
      lesson.example && String(lesson.example).trim().length > 0
        ? `
          <div class="lesson-example">
            <div class="example-tag">Exemplum · Anwendung</div>
            ${formatRichTextBlocks(lesson.example)}
          </div>
        `
        : "";

    return `
      <div class="card-meta-row">
        <div class="card-context">
          <span class="book-badge">${escapeHtml(lesson.bookTitle)}</span>
          <span class="chapter-label">${escapeHtml(lesson.chapterTitle)}</span>
        </div>
        <button
          type="button"
          class="btn-bookmark ${saved ? "bookmarked" : ""}"
          data-action="toggle-bookmark"
          data-lesson-id="${escapeHtml(lesson.id)}"
          aria-label="${saved ? "Aus Codex entfernen" : "Im Codex speichern"}"
          title="${saved ? "Aus Codex entfernen" : "Im Codex speichern"}"
        >
          ${bookmarkIconSvg(saved)}
        </button>
      </div>

      <h1 class="lesson-title">${escapeHtml(cleanTitle)}</h1>

      ${
        showSeparateTakeaway
          ? `<div class="lesson-takeaway-box">${escapeHtml(cleanTakeaway)}</div>`
          : ""
      }

      <div class="lesson-body">
        ${bodyHtml}
      </div>

      ${exampleHtml}

      <div class="card-footer-stats">
        <span>${escapeHtml(lesson.bookAuthor || "Auctor")}</span>
        <span>${views}× STUDIERT</span>
      </div>
    `;
  }

  // ========================================================================
  // HOME / ORACULUM VIEW
  // ========================================================================
  function loadNextHomePost(advance = true) {
    if (advance || !state.currentHomeLessonId) {
      const next = pickWeightedRandomLesson(state.currentHomeLessonId);
      if (next) {
        state.currentHomeLessonId = next.id;
        incrementViewCount(next.id);
      }
    }
    renderHomeView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderHomeView() {
    const cardEl = document.getElementById("homeLessonCard");
    const pillEl = document.getElementById("homeCoveragePill");

    const seenCount = ALL_LESSONS.filter((l) => getViewCount(l.id) > 0).length;
    pillEl.textContent = `${seenCount} / ${ALL_LESSONS.length} STUDIERT`;

    const lesson = LESSON_MAP.get(state.currentHomeLessonId);
    cardEl.innerHTML = renderLessonCardHtml(lesson);
  }

  // ========================================================================
  // BIBLIOTHECA VIEW (Dynamische Kategorien + Live-Suche + Buchdetails)
  // ========================================================================
  function renderLibraryView() {
    const container = document.getElementById("libraryContainer");
    const route = state.libraryRoute;

    // 1. Einzelne Lehre im Detail
    if (route.mode === "lesson-detail" && route.lessonId) {
      const lesson = LESSON_MAP.get(route.lessonId);
      container.innerHTML = `
        <div class="back-bar">
          <button type="button" class="btn-back" data-action="lib-back-to-book">
            ← Zurück zum Werk
          </button>
        </div>
        <article class="marble-tablet">
          ${renderLessonCardHtml(lesson)}
        </article>
      `;
      return;
    }

    // 2. Kapitel & Lehren eines bestimmten Buches
    if (route.mode === "book-detail" && route.bookId) {
      const book = BOOK_MAP.get(route.bookId);
      if (!book) {
        state.libraryRoute = { mode: "books", bookId: null, lessonId: null };
        renderLibraryView();
        return;
      }

      const chaptersHtml = (book.chapters || [])
        .map((chapter) => {
          const lessons = chapter.lessons || [];
          if (lessons.length === 0) return "";

          const lessonsHtml = lessons
            .map((lesson) => {
              const saved = isBookmarked(lesson.id);
              const views = getViewCount(lesson.id);
              const previewText = String(lesson.text || "").replace(/\*\*/g, "");

              return `
                <div class="lesson-list-item">
                  <button
                    type="button"
                    class="lesson-item-main"
                    data-action="lib-open-lesson"
                    data-lesson-id="${escapeHtml(lesson.id)}"
                  >
                    <h3 class="lesson-item-title">${escapeHtml(lesson.title)}</h3>
                    <p class="lesson-item-preview">${escapeHtml(previewText)}</p>
                    <div class="lesson-item-meta">
                      ${views > 0 ? `<span class="seen-dot" aria-hidden="true"></span>` : ""}
                      <span>${views > 0 ? `${views}× studiert` : "Ungelesen"}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    class="btn-bookmark ${saved ? "bookmarked" : ""}"
                    data-action="toggle-bookmark"
                    data-lesson-id="${escapeHtml(lesson.id)}"
                    aria-label="${saved ? "Aus Codex entfernen" : "Im Codex speichern"}"
                  >
                    ${bookmarkIconSvg(saved)}
                  </button>
                </div>
              `;
            })
            .join("");

          return `
            <div class="chapter-block">
              <h2 class="chapter-heading">${escapeHtml(chapter.title)}</h2>
              <div class="lesson-list">${lessonsHtml}</div>
            </div>
          `;
        })
        .join("");

      container.innerHTML = `
        <div class="back-bar">
          <button type="button" class="btn-back" data-action="lib-back-to-books">
            ← Alle Werke
          </button>
        </div>
        <div class="book-detail-banner">
          ${renderBookSpineHtml(book, book._index)}
          <div class="book-detail-meta">
            <h2>${escapeHtml(book.title)}</h2>
            <span class="author">${escapeHtml(book.author || "")}</span>
            <span class="cat-tag">${escapeHtml(book.category || "Allgemein")}</span>
          </div>
        </div>
        ${
          chaptersHtml ||
          `<div class="empty-state"><h3>Noch keine Inschriften</h3><p>Für dieses Buch wurden noch keine Lehren hinterlegt.</p></div>`
        }
      `;
      return;
    }

    // 3. Gesamtübersicht aller Bücher (dynamisch nach Kategorien gruppiert)
    const query = state.librarySearch.trim().toLowerCase();

    // Wenn gesucht wird, passende Lehren direkt anzeigen
    if (query.length > 0) {
      const matchingLessons = ALL_LESSONS.filter(
        (l) =>
          l.title.toLowerCase().includes(query) ||
          l.text.toLowerCase().includes(query) ||
          l.bookTitle.toLowerCase().includes(query) ||
          l.bookAuthor.toLowerCase().includes(query) ||
          (l.example && l.example.toLowerCase().includes(query))
      );

      const resultsHtml =
        matchingLessons.length > 0
          ? matchingLessons
              .map((lesson) => {
                const saved = isBookmarked(lesson.id);
                const previewText = String(lesson.text || "").replace(/\*\*/g, "");
                return `
                  <div class="lesson-list-item">
                    <button
                      type="button"
                      class="lesson-item-main"
                      data-action="lib-open-lesson-direct"
                      data-book-id="${escapeHtml(lesson.bookId)}"
                      data-lesson-id="${escapeHtml(lesson.id)}"
                    >
                      <div class="lesson-item-book-tag">${escapeHtml(lesson.bookTitle)} · ${escapeHtml(lesson.chapterTitle)}</div>
                      <h3 class="lesson-item-title">${escapeHtml(lesson.title)}</h3>
                      <p class="lesson-item-preview">${escapeHtml(previewText)}</p>
                    </button>
                    <button
                      type="button"
                      class="btn-bookmark ${saved ? "bookmarked" : ""}"
                      data-action="toggle-bookmark"
                      data-lesson-id="${escapeHtml(lesson.id)}"
                      aria-label="${saved ? "Aus Codex entfernen" : "Im Codex speichern"}"
                    >
                      ${bookmarkIconSvg(saved)}
                    </button>
                  </div>
                `;
              })
              .join("")
          : `<div class="empty-state"><h3>Keine Treffer</h3><p>Keine Inschrift entspricht deiner Suche nach „${escapeHtml(state.librarySearch)}“.</p></div>`;

      container.innerHTML = `
        <div class="section-header-row">
          <div>
            <h1 class="section-heading">Bibliotheca</h1>
            <p class="section-subheading">${matchingLessons.length} Treffer für „${escapeHtml(state.librarySearch)}“</p>
          </div>
        </div>
        <div class="search-bar-wrap">
          <input
            type="search"
            id="librarySearchInput"
            class="stone-search-input"
            placeholder="Suche nach Buch, Autor oder Lehre..."
            value="${escapeHtml(state.librarySearch)}"
            aria-label="Inschriften durchsuchen"
          />
        </div>
        <div class="lesson-list">${resultsHtml}</div>
      `;
      bindSearchInputFocus();
      return;
    }

    // Kategorien dynamisch in der Reihenfolge ihres Auftretens in data.js sammeln
    const categoriesMap = new Map();
    BOOKS_DATA.forEach((book, idx) => {
      if (!book || !book.id) return;
      const cat = book.category || "Allgemein";
      if (!categoriesMap.has(cat)) {
        categoriesMap.set(cat, []);
      }
      categoriesMap.get(cat).push({ book, index: idx });
    });

    const categoriesHtml = Array.from(categoriesMap.entries())
      .map(([categoryName, entries]) => {
        const cardsHtml = entries
          .map(({ book, index }) => {
            const totalLessons = (book.chapters || []).reduce(
              (sum, ch) => sum + (ch.lessons ? ch.lessons.length : 0),
              0
            );
            const seenLessons = (book.chapters || []).reduce(
              (sum, ch) =>
                sum +
                (ch.lessons
                  ? ch.lessons.filter((l) => getViewCount(l.id) > 0).length
                  : 0),
              0
            );
            const pct =
              totalLessons > 0 ? Math.round((seenLessons / totalLessons) * 100) : 0;

            return `
              <button
                type="button"
                class="book-card"
                data-action="lib-open-book"
                data-book-id="${escapeHtml(book.id)}"
              >
                ${renderBookSpineHtml(book, index)}
                <div class="book-card-info">
                  <div>
                    <h2 class="book-card-title">${escapeHtml(book.title)}</h2>
                    <p class="book-card-author">${escapeHtml(book.author || "")}</p>
                  </div>
                  <div class="book-progress-wrap">
                    <div class="book-progress-labels">
                      <span>${seenLessons} / ${totalLessons} Lehren</span>
                      <span>${pct}%</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill" style="width: ${pct}%;"></div>
                    </div>
                  </div>
                </div>
              </button>
            `;
          })
          .join("");

        return `
          <section class="category-section">
            <h2 class="category-title">${escapeHtml(categoryName)}</h2>
            <div class="books-grid">${cardsHtml}</div>
          </section>
        `;
      })
      .join("");

    container.innerHTML = `
      <div class="section-header-row">
        <div>
          <h1 class="section-heading">Bibliotheca</h1>
          <p class="section-subheading">${BOOKS_DATA.length} Werke · ${ALL_LESSONS.length} Lehren</p>
        </div>
        <button type="button" class="btn-secondary-sm danger" data-action="reset-stats">
          Fortschritt resetten
        </button>
      </div>
      <div class="search-bar-wrap">
        <input
          type="search"
          id="librarySearchInput"
          class="stone-search-input"
          placeholder="Suche nach Buch, Autor oder Lehre..."
          value="${escapeHtml(state.librarySearch)}"
          aria-label="Inschriften durchsuchen"
        />
      </div>
      ${categoriesHtml}
    `;
    bindSearchInputFocus();
  }

  function bindSearchInputFocus() {
    const input = document.getElementById("librarySearchInput");
    if (!input) return;
    input.addEventListener("input", (e) => {
      state.librarySearch = e.target.value;
      renderLibraryView();
      const restored = document.getElementById("librarySearchInput");
      if (restored) {
        restored.focus();
        const len = restored.value.length;
        restored.setSelectionRange(len, len);
      }
    });
  }

  // ========================================================================
  // CODEX / BOOKMARKS VIEW
  // ========================================================================
  function renderBookmarksView() {
    const container = document.getElementById("bookmarksContainer");
    const route = state.bookmarksRoute;

    if (route.mode === "lesson-detail" && route.lessonId) {
      const lesson = LESSON_MAP.get(route.lessonId);
      container.innerHTML = `
        <div class="back-bar">
          <button type="button" class="btn-back" data-action="bm-back-to-list">
            ← Zurück zum Codex
          </button>
        </div>
        <article class="marble-tablet">
          ${renderLessonCardHtml(lesson)}
        </article>
      `;
      return;
    }

    const bookmarkedLessons = state.bookmarks
      .map((id) => LESSON_MAP.get(id))
      .filter(Boolean);

    if (bookmarkedLessons.length === 0) {
      container.innerHTML = `
        <div class="section-header-row">
          <div>
            <h1 class="section-heading">Codex</h1>
            <p class="section-subheading">Deine verewigten Prinzipien zum Wiederholen</p>
          </div>
        </div>
        <div class="empty-state">
          <h3>Der Codex ist noch leer</h3>
          <p>Markiere wertvolle Lehren mit dem Lesezeichen-Symbol im Oraculum oder in der Bibliotheca, um sie hier zu bewahren.</p>
        </div>
      `;
      return;
    }

    const listHtml = bookmarkedLessons
      .map((lesson) => {
        const previewText = String(lesson.text || "").replace(/\*\*/g, "");
        return `
          <div class="lesson-list-item">
            <button
              type="button"
              class="lesson-item-main"
              data-action="bm-open-lesson"
              data-lesson-id="${escapeHtml(lesson.id)}"
            >
              <div class="lesson-item-book-tag">${escapeHtml(lesson.bookTitle)} · ${escapeHtml(lesson.chapterTitle)}</div>
              <h3 class="lesson-item-title">${escapeHtml(lesson.title)}</h3>
              <p class="lesson-item-preview">${escapeHtml(previewText)}</p>
            </button>
            <button
              type="button"
              class="btn-bookmark bookmarked"
              data-action="toggle-bookmark"
              data-lesson-id="${escapeHtml(lesson.id)}"
              aria-label="Aus Codex entfernen"
              title="Aus Codex entfernen"
            >
              ${bookmarkIconSvg(true)}
            </button>
          </div>
        `;
      })
      .join("");

    container.innerHTML = `
      <div class="section-header-row">
        <div>
          <h1 class="section-heading">Codex</h1>
          <p class="section-subheading">${bookmarkedLessons.length} bewahrte ${bookmarkedLessons.length === 1 ? "Inschrift" : "Inschriften"}</p>
        </div>
      </div>
      <div class="lesson-list">
        ${listHtml}
      </div>
    `;
  }

  // ========================================================================
  // Navigation & Global Event Handling
  // ========================================================================
  function switchTab(tabName) {
    state.activeTab = tabName;

    document.querySelectorAll(".nav-tab").forEach((btn) => {
      const isTarget = btn.dataset.tab === tabName;
      btn.classList.toggle("active", isTarget);
      if (isTarget) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    document.querySelectorAll(".view-section").forEach((section) => {
      const isTarget = section.id === `view-${tabName}`;
      section.hidden = !isTarget;
      section.classList.toggle("active", isTarget);
    });

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderCurrentView() {
    updateHeaderMeta();
    if (state.activeTab === "home") renderHomeView();
    if (state.activeTab === "library") renderLibraryView();
    if (state.activeTab === "bookmarks") renderBookmarksView();
  }

  function updateBookmarkBadge() {
    const badge = document.getElementById("bookmarkBadge");
    const count = state.bookmarks.filter((id) => LESSON_MAP.has(id)).length;
    badge.textContent = String(count);
    badge.hidden = count === 0;
  }

  function updateHeaderMeta() {
    const headerMeta = document.getElementById("headerMeta");
    const totalViews = Object.values(state.viewCounts).reduce(
      (a, b) => a + Number(b || 0),
      0
    );
    headerMeta.textContent = `${totalViews} LECTIO`;
  }

  let toastTimer = null;
  function showToast(message) {
    const toastEl = document.getElementById("toast");
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2100);
  }

  document.addEventListener("click", (event) => {
    const navBtn = event.target.closest(".nav-tab");
    if (navBtn) {
      const targetTab = navBtn.dataset.tab;
      if (targetTab === state.activeTab) {
        if (targetTab === "library") {
          state.libraryRoute = { mode: "books", bookId: null, lessonId: null };
          state.librarySearch = "";
        } else if (targetTab === "bookmarks") {
          state.bookmarksRoute = { mode: "list", lessonId: null };
        }
      }
      switchTab(targetTab);
      return;
    }

    const actionEl = event.target.closest("[data-action]");
    if (!actionEl) return;

    const action = actionEl.dataset.action;

    if (action === "toggle-bookmark") {
      const lessonId = actionEl.dataset.lessonId;
      if (lessonId) toggleBookmark(lessonId);
      return;
    }

    if (action === "lib-open-book") {
      state.libraryRoute = {
        mode: "book-detail",
        bookId: actionEl.dataset.bookId,
        lessonId: null
      };
      renderLibraryView();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (action === "lib-open-lesson") {
      state.libraryRoute = {
        ...state.libraryRoute,
        mode: "lesson-detail",
        lessonId: actionEl.dataset.lessonId
      };
      renderLibraryView();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (action === "lib-open-lesson-direct") {
      state.libraryRoute = {
        mode: "lesson-detail",
        bookId: actionEl.dataset.bookId,
        lessonId: actionEl.dataset.lessonId
      };
      renderLibraryView();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (action === "lib-back-to-book") {
      state.libraryRoute = {
        ...state.libraryRoute,
        mode: "book-detail",
        lessonId: null
      };
      renderLibraryView();
      return;
    }

    if (action === "lib-back-to-books") {
      state.libraryRoute = {
        mode: "books",
        bookId: null,
        lessonId: null
      };
      renderLibraryView();
      return;
    }

    if (action === "bm-open-lesson") {
      state.bookmarksRoute = {
        mode: "lesson-detail",
        lessonId: actionEl.dataset.lessonId
      };
      renderBookmarksView();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (action === "bm-back-to-list") {
      state.bookmarksRoute = {
        mode: "list",
        lessonId: null
      };
      renderBookmarksView();
      return;
    }

    if (action === "reset-stats") {
      const confirmed = window.confirm(
        "Möchtest du deinen gesamten Lern- und Aufruf-Fortschritt wirklich zurücksetzen? Dein Codex (Bookmarks) bleibt erhalten."
      );
      if (confirmed) {
        state.viewCounts = {};
        saveViewCounts();
        showToast("Fortschritt zurückgesetzt");
        renderCurrentView();
      }
    }
  });

  document.getElementById("nextPostBtn").addEventListener("click", () => {
    loadNextHomePost(true);
  });

  // Initialisierung
  function init() {
    updateBookmarkBadge();
    const initialLesson = pickWeightedRandomLesson(null);
    if (initialLesson) {
      state.currentHomeLessonId = initialLesson.id;
      incrementViewCount(initialLesson.id);
    }
    renderCurrentView();
  }

  init();
})();
