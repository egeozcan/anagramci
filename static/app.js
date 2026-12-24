(function () {
  var activeChip = null;

  function clearHighlights(block) {
    var chips = block.querySelectorAll(".letter-chip");
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.remove("letter-chip--full", "letter-chip--partial");
    }
  }

  function clearUnavailableMarks(block) {
    var chips = block.querySelectorAll(".word-chip--unavailable");
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.remove("word-chip--unavailable");
    }
  }

  function readPoolFromDom(block) {
    var pool = {};
    var chips = block.querySelectorAll(".letter-chip[data-letter]");
    for (var i = 0; i < chips.length; i++) {
      var letter = chips[i].dataset.letter;
      var count = parseInt(chips[i].querySelector("sup").textContent, 10);
      pool[letter] = count;
    }
    return pool;
  }

  function subtractWordFromPool(pool, word, mapping) {
    var result = {};
    for (var k in pool) result[k] = pool[k];
    var lower = word.toLocaleLowerCase("tr-TR");
    for (var ch of lower) {
      if (ch === " ") continue;
      var n = mapping[ch] || ch;
      var c = result[n] || 0;
      if (c <= 1) { delete result[n]; } else { result[n] = c - 1; }
    }
    return result;
  }

  function wordFitsPool(word, pool, mapping) {
    var needed = {};
    var lower = word.toLocaleLowerCase("tr-TR");
    for (var ch of lower) {
      if (ch === " ") continue;
      var n = mapping[ch] || ch;
      needed[n] = (needed[n] || 0) + 1;
    }
    for (var k in needed) {
      if ((pool[k] || 0) < needed[k]) return false;
    }
    return true;
  }

  function markUnavailableSuggestions(block, wordChip) {
    if (wordChip.closest(".panel--pruning")) return; // what fits together is beside the point
    var pool = readPoolFromDom(block);
    var pairs = JSON.parse(block.dataset.mapping || "[]");
    var mapping = buildMapping(pairs);
    var hoveredWord = wordChip.textContent.toLocaleLowerCase("tr-TR");
    var hypothetical = subtractWordFromPool(pool, hoveredWord, mapping);

    var allChips = block.querySelectorAll(".word-chip");
    for (var i = 0; i < allChips.length; i++) {
      if (allChips[i] === wordChip) continue;
      var w = allChips[i].textContent.toLocaleLowerCase("tr-TR");
      if (!wordFitsPool(w, hypothetical, mapping)) {
        allChips[i].classList.add("word-chip--unavailable");
      }
    }
  }

  function buildMapping(pairs) {
    var map = {};
    for (var i = 0; i < pairs.length; i++) {
      map[pairs[i][0]] = pairs[i][1];
    }
    return map;
  }

  function highlightLetters(wordChip) {
    var block = wordChip.closest(".combination-block");
    if (!block) return;

    clearHighlights(block);

    var pairs = JSON.parse(block.dataset.mapping || "[]");
    var mapping = buildMapping(pairs);

    var word = wordChip.textContent.toLocaleLowerCase("tr-TR");
    var needed = {};
    for (var ch of word) {
      if (ch === " ") continue;
      var n = mapping[ch] || ch;
      needed[n] = (needed[n] || 0) + 1;
    }

    // An ending needs only what the word it is put on doesn't have.
    for (var had of wordChip.dataset.from || "") needed[mapping[had] || had]--;

    var letterChips = block.querySelectorAll(".letter-chip");
    for (var i = 0; i < letterChips.length; i++) {
      var lc = letterChips[i];
      var letter = lc.dataset.letter;
      var available = parseInt(lc.querySelector("sup").textContent, 10);
      var count = needed[letter] || 0;
      if (count <= 0) continue;
      lc.classList.add(count >= available ? "letter-chip--full" : "letter-chip--partial");
    }
  }

  // Prevent buttons and the ✦ badge link inside <summary> from toggling the
  // combination details (Cmd/middle-click on the badge keeps the page).
  // ✦ Sergile instead opens it, so the form it loads into the panels is visible.
  document.addEventListener("click", function (e) {
    var comboHeader = e.target.closest(".combination-header");
    if (comboHeader && e.target.closest(".btn, .reveal-badge")) {
      var details = comboHeader.closest("details");
      if (details) {
        var keepOpen = details.open || !!e.target.closest(".btn-sergile");
        requestAnimationFrame(function () {
          details.open = keepOpen;
        });
      }
    }
  });

  // -------------------------------------------------------------------------
  // Vitrin: cancel the Sergile form, copy buttons (reveal.js has its own copy)
  // -------------------------------------------------------------------------
  document.addEventListener("click", function (e) {
    var cancel = e.target.closest(".btn-reveal-cancel");
    if (cancel) {
      var slot = cancel.closest(".reveal-slot");
      if (slot) slot.innerHTML = "";
      return;
    }
    var btn = e.target.closest(".btn-copy");
    if (!btn) return;
    var text = btn.dataset.copyPath ? location.origin + btn.dataset.copyPath : btn.dataset.copy || "";
    function fallback() {
      var old = btn.parentNode.querySelector(".copy-fallback");
      if (old) old.remove();
      var wrap = document.createElement("div");
      wrap.className = "copy-fallback";
      var ta = document.createElement("textarea");
      ta.readOnly = true;
      ta.value = text;
      var hint = document.createElement("small");
      hint.textContent = canHover.matches ? "Kopyalamak için Ctrl/⌘+C" : "Kopyalamak için basılı tut";
      wrap.appendChild(ta);
      wrap.appendChild(hint);
      btn.insertAdjacentElement("afterend", wrap);
      ta.focus();
      ta.select();
    }
    // Store the real label once: a quick double click must not restore "Kopyalandı ✓".
    function done() {
      if (btn.dataset.label == null) btn.dataset.label = btn.textContent;
      btn.textContent = "Kopyalandı ✓";
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(function () { btn.textContent = btn.dataset.label; }, 1500);
    }
    try {
      navigator.clipboard.writeText(text).then(done, fallback);
    } catch (err) { fallback(); }
  });

  var canHover = matchMedia("(hover: hover)");
  var fitTimer;
  document.addEventListener("mouseover", function (e) {
    var wordChip = e.target.closest(".word-chip");

    if (wordChip === activeChip) return;
    clearTimeout(fitTimer);

    // Clear old highlights
    if (activeChip) {
      var oldBlock = activeChip.closest(".combination-block");
      if (oldBlock) {
        clearHighlights(oldBlock);
        clearUnavailableMarks(oldBlock);
      }
      activeChip = null;
    }

    // A tap leaves its "hover" behind on whatever comes to lie there.
    if (!wordChip || !canHover.matches) return;

    activeChip = wordChip;
    highlightLetters(wordChip);
    // Not for a word that merely came to lie under a resting pointer, nor in passing.
    fitTimer = setTimeout(function () {
      var block = wordChip.closest(".combination-block");
      if (block && wordChip === activeChip && !document.body.classList.contains("pointer-resting")) markUnavailableSuggestions(block, wordChip);
    }, 500);
  });

  // Clear when mouse leaves the document
  document.addEventListener("mouseleave", function () {
    clearTimeout(fitTimer);
    if (activeChip) {
      var block = activeChip.closest(".combination-block");
      if (block) {
        clearHighlights(block);
        clearUnavailableMarks(block);
      }
      activeChip = null;
    }
  });

  // -------------------------------------------------------------------------
  // Drag-and-drop reorder for chosen words
  // -------------------------------------------------------------------------
  var dragSrcIndex = null;
  var dragPanel = null;
  var dragFromHandle = false;

  document.addEventListener("mousedown", function (e) {
    dragFromHandle = !!e.target.closest(".drag-handle");
  });

  function clearDropIndicators(list) {
    var items = list.querySelectorAll(".chosen-word-item");
    for (var i = 0; i < items.length; i++) {
      items[i].classList.remove("chosen-word-item--drop-above", "chosen-word-item--drop-below");
    }
  }

  function getWordsFromPanel(panel) {
    var spans = panel.querySelectorAll(".chosen-word-text");
    var words = [];
    for (var i = 0; i < spans.length; i++) {
      words.push(spans[i].textContent);
    }
    return words;
  }

  function submitWords(panel, words) {
    var attemptId = panel.dataset.attemptId;
    var ci = panel.dataset.ci;
    var url = "/attempts/" + encodeURIComponent(attemptId) + "/chosen";
    var vals = { ci: ci };
    for (var i = 0; i < words.length; i++) {
      vals["word_" + i] = words[i];
    }
    htmx.ajax("PUT", url, {
      target: "#combination-" + ci,
      swap: "outerHTML",
      values: vals,
    });
  }

  document.addEventListener("dragstart", function (e) {
    var item = e.target.closest(".chosen-word-item[draggable]");
    if (!item) return;
    // Only allow drag when initiated from the handle
    if (!dragFromHandle) {
      e.preventDefault();
      return;
    }
    dragSrcIndex = parseInt(item.dataset.index, 10);
    dragPanel = item.closest(".panel-chosen");
    item.classList.add("chosen-word-item--dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragSrcIndex.toString());
  });

  document.addEventListener("dragover", function (e) {
    var item = e.target.closest(".chosen-word-item[draggable]");
    if (!item || !dragPanel) return;
    if (!dragPanel.contains(item)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";

    var list = item.closest(".chosen-words-list");
    if (list) clearDropIndicators(list);

    var rect = item.getBoundingClientRect();
    var midY = rect.top + rect.height / 2;
    if (e.clientY < midY) {
      item.classList.add("chosen-word-item--drop-above");
    } else {
      item.classList.add("chosen-word-item--drop-below");
    }
  });

  document.addEventListener("dragleave", function (e) {
    var item = e.target.closest(".chosen-word-item[draggable]");
    if (item) {
      item.classList.remove("chosen-word-item--drop-above", "chosen-word-item--drop-below");
    }
  });

  document.addEventListener("drop", function (e) {
    var item = e.target.closest(".chosen-word-item[draggable]");
    if (!item || !dragPanel) return;
    if (!dragPanel.contains(item)) return;
    e.preventDefault();

    var list = item.closest(".chosen-words-list");
    if (list) clearDropIndicators(list);

    var dropIndex = parseInt(item.dataset.index, 10);
    var rect = item.getBoundingClientRect();
    var midY = rect.top + rect.height / 2;
    var insertAfter = e.clientY >= midY;

    var words = getWordsFromPanel(dragPanel);
    if (dragSrcIndex === null || dragSrcIndex === dropIndex) return;

    // Remove dragged word, compute target position
    var word = words.splice(dragSrcIndex, 1)[0];
    var targetIndex = dropIndex > dragSrcIndex ? dropIndex - 1 : dropIndex;
    if (insertAfter) targetIndex++;
    words.splice(targetIndex, 0, word);

    submitWords(dragPanel, words);
    dragSrcIndex = null;
    dragPanel = null;
  });

  document.addEventListener("dragend", function (e) {
    var item = e.target.closest(".chosen-word-item[draggable]");
    if (item) {
      item.classList.remove("chosen-word-item--dragging");
    }
    if (dragPanel) {
      var list = dragPanel.querySelector(".chosen-words-list");
      if (list) clearDropIndicators(list);
    }
    dragSrcIndex = null;
    dragPanel = null;
  });

  // -------------------------------------------------------------------------
  // Live preview as user types in custom word input
  // -------------------------------------------------------------------------

  function textToPool(text, mapping) {
    var pool = {};
    var lower = text.toLocaleLowerCase("tr-TR");
    for (var ch of lower) {
      if (ch === " ") continue;
      var n = mapping[ch] || ch;
      pool[n] = (pool[n] || 0) + 1;
    }
    return pool;
  }

  function charOverflowMasks(sourceText, words, mapping) {
    var pool = textToPool(sourceText, mapping);
    var result = [];
    for (var wi = 0; wi < words.length; wi++) {
      var word = words[wi];
      var lower = word.toLocaleLowerCase("tr-TR");
      var used = {};
      var masks = [];
      for (var ch of lower) {
        if (ch === " ") { masks.push(false); continue; }
        var n = mapping[ch] || ch;
        var usedCount = used[n] || 0;
        var available = pool[n] || 0;
        masks.push(usedCount >= available);
        used[n] = usedCount + 1;
      }
      result.push(masks);
      // subtract word from pool
      for (var ch of lower) {
        if (ch === " ") continue;
        var n = mapping[ch] || ch;
        var c = pool[n] || 0;
        if (c <= 1) { delete pool[n]; } else { pool[n] = c - 1; }
      }
    }
    return { masks: result, remainingPool: pool };
  }

  function escapeHtmlJs(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderPhraseHtml(words, masks) {
    var parts = [];
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var mask = masks[i];
      if (!mask || !mask.some(Boolean)) {
        parts.push(escapeHtmlJs(w));
        continue;
      }
      var chars = [...w];
      var html = "";
      var inOverflow = false;
      for (var c = 0; c < chars.length; c++) {
        var over = mask[c];
        if (over && !inOverflow) { html += '<span class="chosen-phrase-overflow">'; inOverflow = true; }
        if (!over && inOverflow) { html += '</span>'; inOverflow = false; }
        html += escapeHtmlJs(chars[c]);
      }
      if (inOverflow) html += '</span>';
      parts.push(html);
    }
    return parts.join(" ");
  }

  function renderRemainingHtml(pool, over) {
    var kinds = over.filter(function (l, i) { return over.indexOf(l) === i; });
    var named = kinds.length > 6 ? over.length + " harf" : kinds.map(function (l) {
      var n = over.filter(function (x) { return x === l; }).length;
      return l + (n > 1 ? " ×" + n : "");
    }).join(", ");
    var overNote = over.length ? '<p class="over-note">Fazla: ' + escapeHtmlJs(named) + "</p>" : "";
    var keys = Object.keys(pool).sort(function (a, b) {
      return a.localeCompare(b, "tr-TR");
    });
    var total = 0;
    for (var i = 0; i < keys.length; i++) total += pool[keys[i]];
    if (keys.length === 0) {
      return overNote || '<p class="done-note">Bütün harfler kullanıldı.</p>';
    }
    var chips = keys.map(function (k) {
      return '<span class="letter-chip" data-letter="' + escapeHtmlJs(k) + '">' +
        escapeHtmlJs(k) + '<sup' + (pool[k] === 1 ? ' class="visually-hidden"' : '') + '>' + pool[k] + '</sup></span>';
    }).join("");
    return overNote + '<div class="letter-chips' + (keys.length > 16 ? " letter-chips--many" : "") + '">' + chips + '</div>';
  }

  // Re-render the chosen phrase + remaining letters for an arbitrary word list
  function renderLivePreview(panel, allWords) {
    var block = panel.closest(".combination-block");
    if (!block) return;

    var sourceText = block.dataset.sourceText || "";
    var pairs = JSON.parse(block.dataset.mapping || "[]");
    var mapping = buildMapping(pairs);

    var result = charOverflowMasks(sourceText, allWords, mapping);

    // While a word is edited, the header shows the phrase as it would become.
    var live = block.querySelector(".combination-live");
    if (live) live.remove();
    if (panel.classList.contains("panel-chosen--editing")) {
      live = document.createElement("span");
      live.className = "combination-live";
      live.innerHTML = renderPhraseHtml(allWords, result.masks);
      block.querySelector(".combination-preview").before(live);
    }
    // A finished anagram being edited isn't finished: letters instead of the board.
    // And what was suggested for the old words gives way to what fits in place of this one.
    block.classList.toggle("combination-block--unsettled", panel.classList.contains("panel-chosen--editing"));

    // Update remaining letters
    var remainingEl = block.querySelector(".panel-remaining");
    if (remainingEl) {
      var total = 0;
      var rKeys = Object.keys(result.remainingPool);
      for (var ri = 0; ri < rKeys.length; ri++) total += result.remainingPool[rKeys[ri]];
      var h3Html = '<h3>Kalan Harfler <span class="remaining-total">(' + total + ')</span></h3>';
      var over = [];
      allWords.forEach(function (w, i) { over = over.concat(Array.from(w).filter(function (_, c) { return result.masks[i] && result.masks[i][c]; })); });
      var phraseLine = allWords.length ? '<p class="remaining-phrase">' + escapeHtmlJs(allWords.join(" ")) + '</p>' : '';
      remainingEl.innerHTML = h3Html + phraseLine + renderRemainingHtml(result.remainingPool, over);
    }
  }

  // -------------------------------------------------------------------------
  // Inline edit on double-click
  // -------------------------------------------------------------------------
  document.addEventListener("dblclick", function (e) {
    var span = e.target.closest(".chosen-word-text");
    if (span) editWord(span.closest(".chosen-word-item"));
  });

  document.addEventListener("click", function (e) {
    var edit = e.target.closest(".btn-edit-word");
    if (edit) return editWord(edit.closest(".chosen-word-item"));

    // Reorder without dragging: works for touch and keyboard.
    var move = e.target.closest(".btn-move-up, .btn-move-down");
    if (!move) return;
    var panel = move.closest(".panel-chosen");
    var words = getWordsFromPanel(panel);
    var i = parseInt(move.closest(".chosen-word-item").dataset.index, 10);
    words.splice(move.matches(".btn-move-up") ? i - 1 : i + 1, 0, words.splice(i, 1)[0]);
    submitWords(panel, words);
  });

  function editWord(item) {
    if (!item) return;
    var span = item.querySelector(".chosen-word-text");
    // Prevent if already editing
    if (item.querySelector(".chosen-word-edit-input")) return;

    var panel = item.closest(".panel-chosen");
    if (!panel) return;

    var originalText = span.textContent;
    var input = document.createElement("input");
    input.type = "text";
    input.className = "chosen-word-edit-input";
    input.value = originalText;
    input.setAttribute("aria-label", "Kelimeyi düzenle");
    panel.classList.add("panel-chosen--editing");
    item.classList.add("chosen-word-item--editing");

    item.draggable = false;
    span.style.display = "none";
    span.parentNode.insertBefore(input, span.nextSibling);
    // Enter and Esc do the same, so these are for the pointer only.
    var actions = [["Kaydet", "M5 13l4 4L19 7", commit], ["Vazgeç", "M9 14l-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-3", cancel]].map(function (a) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-icon btn-edit-action";
      btn.tabIndex = -1;
      btn.title = a[0];
      btn.setAttribute("aria-label", a[0]);
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + a[1] + '"/></svg>';
      btn.addEventListener("mousedown", function (ev) { ev.preventDefault(); }); // keep the field focused
      btn.addEventListener("click", a[2]);
      item.appendChild(btn);
      return btn;
    });
    input.focus();
    input.select();
    var swaps = offerSwaps(panel, item.dataset.index, input, commit);
    renderLivePreview(panel, getWordsFromPanel(panel));

    // The swap removes the input, which fires blur: don't save a second time.
    var done = false;
    function commit() {
      if (done) return;
      var newText = input.value.trim();
      if (!newText || newText === originalText) {
        cancel();
        return;
      }
      var words = getWordsFromPanel(panel);
      var idx = parseInt(item.dataset.index, 10);
      words[idx] = newText;
      done = true;
      // Small screens: back to the words to choose from.
      if (!panel.parentNode.parentNode.querySelector(".panel-done")) stateOf(parseInt(panel.dataset.ci, 10)).unfolded = null;
      submitWords(panel, words);
    }

    function cancel() {
      var hadFocus = document.activeElement === input;
      item.draggable = true;
      panel.classList.remove("panel-chosen--editing");
      item.classList.remove("chosen-word-item--editing");
      actions.forEach(function (btn) { btn.remove(); });
      span.style.display = "";
      swaps.remove();
      if (input.parentNode) input.parentNode.removeChild(input);
      if (hadFocus) item.querySelector(".btn-edit-word").focus();
      renderLivePreview(panel, getWordsFromPanel(panel));
    }

    // Live-update phrase + remaining letters while editing
    input.addEventListener("input", function () {
      var words = getWordsFromPanel(panel);
      var idx = parseInt(item.dataset.index, 10);
      var draft = input.value.trim().toLocaleLowerCase("tr-TR");
      if (draft) words[idx] = draft;
      else words.splice(idx, 1);
      renderLivePreview(panel, words);
    });

    input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") {
        ev.preventDefault();
        commit();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        cancel();
      } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        swaps.step(ev.key === "ArrowDown" ? 1 : -1);
      }
    });

    input.addEventListener("blur", function () {
      // Small delay to let potential keydown (Enter/Escape) fire first
      setTimeout(function () {
        if (input.parentNode) commit();
      }, 0);
    });
  }

  // While a word is edited, the other side lists what fits in its place: press
  // one, or go through them with the arrow keys. Typing narrows them down.
  function offerSwaps(panel, index, input, commit) {
    var side = panel.closest(".combination-block").querySelector(".panel-suggestions");
    var box = document.createElement("div");
    box.className = "swap-panel";
    side.style.minHeight = side.offsetHeight + "px"; // the page keeps its length
    box.innerHTML = '<p class="empty-state">Yerine sığan kelimeler aranıyor…</p>';
    side.append(box);
    fetch("/attempts/" + encodeURIComponent(panel.dataset.attemptId) + "/swaps?ci=" + panel.dataset.ci + "&i=" + index)
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (html) { box.innerHTML = html; }, function () {});
    var chips = function () { return Array.from(box.querySelectorAll(".swap-word:not([hidden])")); };
    var at = -1, stepping = false;
    box.addEventListener("mousedown", function (e) { e.preventDefault(); }); // keep the field focused
    box.addEventListener("click", function (e) {
      var chip = e.target.closest(".swap-word");
      if (!chip) return;
      input.value = chip.textContent;
      commit();
    });
    input.addEventListener("input", function () {
      if (stepping) return;
      at = -1;
      var q = input.value.trim().toLocaleLowerCase("tr-TR");
      box.querySelectorAll(".swap-word").forEach(function (c) {
        c.hidden = !c.textContent.includes(q);
        c.classList.remove("swap-word--current");
      });
      box.querySelectorAll(".inflected-title").forEach(function (title) { title.hidden = !title.nextElementSibling.querySelector(".swap-word:not([hidden])"); });
      box.classList.toggle("swap-panel--none", chips().length === 0);
    });
    return {
      remove: function () { box.remove(); side.style.minHeight = ""; },
      step: function (by) {
        var list = chips();
        if (!list.length) return;
        if (list[at]) list[at].classList.remove("swap-word--current");
        at = at < 0 ? (by > 0 ? 0 : list.length - 1) : (at + by + list.length) % list.length;
        list[at].classList.add("swap-word--current");
        list[at].scrollIntoView({ block: "nearest" });
        input.value = list[at].textContent;
        stepping = true;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        stepping = false;
      },
    };
  }

  // -------------------------------------------------------------------------
  // Summary preview morph: rearrange chosen letters into source text on hover
  // -------------------------------------------------------------------------

  var morphedPreview = null;
  var morphAnimations = [];

  function morphPreview(previewEl) {
    // Cancel any in-flight animations (e.g. from rapid hover/unhover)
    for (var k = 0; k < morphAnimations.length; k++) {
      morphAnimations[k].cancel();
    }
    morphAnimations = [];

    var chosenLayer = previewEl.querySelector(".phrase-layer--chosen");
    var sourceLayer = previewEl.querySelector(".phrase-layer--source");
    if (!chosenLayer || !sourceLayer) return;

    // Parse char map: "ci:si,ci:si,..."
    var mapStr = previewEl.dataset.charMap || "";
    var charMap = {};
    if (mapStr) {
      var pairs = mapStr.split(",");
      for (var i = 0; i < pairs.length; i++) {
        var kv = pairs[i].split(":");
        charMap[kv[0]] = kv[1];
      }
    }

    var chosenChars = chosenLayer.querySelectorAll(".phrase-char");
    morphAnimations = [];

    for (var i = 0; i < chosenChars.length; i++) {
      var ci = chosenChars[i].dataset.ci;
      var si = charMap[ci];
      var isOverflow = chosenChars[i].classList.contains("phrase-char--overflow") || chosenChars[i].classList.contains("phrase-char--punct-overflow");

      if (isOverflow) {
        // Fade out overflow chars
        var fadeOut = chosenChars[i].animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration: 300, easing: "ease", fill: "forwards" }
        );
        morphAnimations.push(fadeOut);
        continue;
      }

      if (si === undefined) continue;

      var targetEl = sourceLayer.querySelector('.phrase-char[data-si="' + si + '"]');
      if (!targetEl) continue;

      var chosenRect = chosenChars[i].getBoundingClientRect();
      var targetRect = targetEl.getBoundingClientRect();

      var dx = targetRect.left - chosenRect.left;
      var dy = targetRect.top - chosenRect.top;

      var anim = chosenChars[i].animate(
        [
          { transform: "translate(0, 0)" },
          { transform: "translate(" + dx + "px, " + dy + "px)" }
        ],
        { duration: 400, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" }
      );
      morphAnimations.push(anim);
    }

    // Fade in source-only chars
    var sourceOnlyChars = sourceLayer.querySelectorAll(".phrase-char--source-only");
    for (var j = 0; j < sourceOnlyChars.length; j++) {
      var fadeIn = sourceOnlyChars[j].animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 300, easing: "ease", delay: 150, fill: "forwards" }
      );
      morphAnimations.push(fadeIn);
    }

    previewEl.classList.add("combination-preview--morphing");
  }

  function unmorphPreview(previewEl) {
    // Reverse all running animations so letters slide back smoothly
    for (var i = 0; i < morphAnimations.length; i++) {
      morphAnimations[i].reverse();
    }
    morphAnimations = [];
    previewEl.classList.remove("combination-preview--morphing");
  }

  // On the words themselves and after a moment, so that reaching for the rest
  // of the header (to open or close it) doesn't set them moving.
  var morphTimer;
  document.addEventListener("mouseover", function (e) {
    if (!canHover.matches) return;
    var preview = e.target.closest(".combination-preview[data-char-map]");

    clearTimeout(morphTimer);
    if (preview && preview === morphedPreview) return;

    if (morphedPreview) {
      unmorphPreview(morphedPreview);
      morphedPreview = null;
    }

    if (preview && e.target.closest(".phrase-word")) {
      morphTimer = setTimeout(function () {
        if (!preview.isConnected) return;
        morphPreview(preview);
        morphedPreview = preview;
      }, 300);
    }
  });

  // Clear morph when mouse leaves the document entirely
  document.addEventListener("mouseleave", function () {
    clearTimeout(morphTimer);
    if (morphedPreview) {
      unmorphPreview(morphedPreview);
      morphedPreview = null;
    }
  });
  // -------------------------------------------------------------------------
  // Tamamla (fill the rest)
  // -------------------------------------------------------------------------

  function blockIndex(block) {
    return parseInt(block.id.replace("combination-", ""), 10);
  }

  // Hide/unhide re-renders every block: tell the server which ones are open,
  // and remember each open block's search query so it can be restored.
  // Ban/unban (data-keep-query) re-renders only its own block: remember that
  // block's query the same way.
  var pendingQueries = null;
  document.addEventListener("htmx:configRequest", function (e) {
    var elt = e.detail.elt;
    if (!elt || !elt.hasAttribute) return;
    if (elt.hasAttribute("data-keep-query")) {
      var own = elt.closest(".combination-block");
      var ownInput = own && own.querySelector(".suggestions-search input[type=search]");
      pendingQueries = {};
      if (ownInput && ownInput.value.trim()) pendingQueries[blockIndex(own)] = ownInput.value;
      return;
    }
    if (!elt.hasAttribute("data-all-blocks")) return;
    var open = [];
    pendingQueries = {};
    var blocks = document.querySelectorAll(".combination-block");
    for (var i = 0; i < blocks.length; i++) {
      var ci = blockIndex(blocks[i]);
      if (blocks[i].open) open.push(ci);
      var input = blocks[i].querySelector(".suggestions-search input[type=search]");
      if (input && input.value.trim()) pendingQueries[ci] = input.value;
    }
    e.detail.parameters.open = open.join(",");
  });

  function dropPendingQueries() { pendingQueries = null; }
  document.addEventListener("htmx:responseError", dropPendingQueries);
  document.addEventListener("htmx:sendError", dropPendingQueries);

  document.addEventListener("htmx:afterSettle", function (e) {
    var t = e.detail.target;
    if (!pendingQueries || !(t.classList.contains("combinations-container") || /^combination-\d+$/.test(t.id))) return;
    var queries = pendingQueries;
    pendingQueries = null;
    for (var ci in queries) {
      var block = document.getElementById("combination-" + ci);
      if (!block) continue;
      var input = block.querySelector(".suggestions-search input[type=search]");
      if (!input) continue;
      input.value = queries[ci];
      htmx.ajax("GET", input.getAttribute("hx-get"), {
        target: "#suggestions-results-" + ci,
        swap: "innerHTML",
        values: { q: queries[ci] },
      });
      applyFillFilter(block, queries[ci]);
    }
  });

  // Filter fill rows by the search query (mapping-normalized substring).
  function normalizeWithMapping(str, mapping) {
    var out = "";
    for (var ch of str.toLocaleLowerCase("tr-TR")) out += mapping[ch] || ch;
    return out;
  }

  function applyFillFilter(block, query) {
    var section = block.querySelector(".fill-section");
    if (!section) return;
    var mapping = buildMapping(JSON.parse(block.dataset.mapping || "[]"));
    var q = normalizeWithMapping(query.trim(), mapping);
    var groups = section.querySelectorAll(".fill-group");
    var anyVisible = false;
    for (var g = 0; g < groups.length; g++) {
      var rows = groups[g].querySelectorAll(".fill-row");
      var visible = 0;
      for (var r = 0; r < rows.length; r++) {
        var words = normalizeWithMapping(rows[r].dataset.words || "", mapping);
        var match = !q || words.indexOf(q) !== -1;
        rows[r].classList.toggle("fill-row--filtered-out", !match);
        if (match) visible++;
      }
      groups[g].classList.toggle("fill-group--filtering", !!q);
      groups[g].hidden = q && visible === 0;
      var count = groups[g].querySelector(".fill-count");
      if (count) {
        if (!count.dataset.total) count.dataset.total = count.textContent;
        count.textContent = q ? visible : count.dataset.total;
      }
      if (q && visible > 0) groups[g].open = true;
      if (visible > 0) anyVisible = true;
    }
    // No ready solution with this word: leave the message to the word list.
    section.hidden = !!q && groups.length > 0 && !anyVisible;
  }

  document.addEventListener("input", function (e) {
    var input = e.target.closest(".suggestions-search input[type=search]");
    if (!input) return;
    var block = input.closest(".combination-block");
    if (block) applyFillFilter(block, input.value);
  });

  // A lazily loaded fill section should respect an already-typed query.
  // (htmx:load, because the swap replaces the element its other events go to.)
  document.addEventListener("htmx:load", function (e) {
    var t = e.detail.elt;
    if (!t || !t.classList || !t.classList.contains("fill-section")) return;
    applyPanelState();
    var block = document.getElementById(t.id.replace("fill-", "combination-"));
    var input = block && block.querySelector(".suggestions-search input[type=search]");
    if (input && input.value.trim()) applyFillFilter(block, input.value);
  });

  document.addEventListener("click", function (e) {
    var more = e.target.closest(".fill-more");
    if (!more) return;
    var group = more.closest(".fill-group");
    if (group) group.classList.add("fill-group--expanded");
  });

  // Loading more words replaces the button: go on from the first new one.
  document.addEventListener("htmx:beforeSwap", function (e) {
    var more = e.detail.target;
    if (!e.detail.shouldSwap || !more || !more.matches(".btn-load-more") || document.activeElement !== more) return;
    var last = more.previousElementSibling;
    document.addEventListener("htmx:afterSettle", function goOnReading(settled) {
      if (settled.detail.xhr !== e.detail.xhr) return;
      document.removeEventListener("htmx:afterSettle", goOnReading);
      var next = last && last.nextElementSibling;
      if (next) (next.querySelector(".word-chip") || next).focus({ preventScroll: true });
    });
  });

  document.addEventListener("click", function (e) {
    var more = e.target.closest(".endings-more");
    if (!more) return;
    var chips = more.parentNode;
    chips.classList.add("ending-chips--all");
    more.remove();
    chips.querySelector(".ending-chip--extra").focus({ preventScroll: true });
  });

  // Hover: row → whole-phrase preview in the summary; token → letter highlight.
  var activeFillRow = null;
  var activeFillWord = null;

  function clearFillRow() {
    if (!activeFillRow) return;
    var block = activeFillRow.closest(".combination-block");
    if (block) block.classList.remove("combination-block--fill-preview");
    activeFillRow = null;
  }

  function clearFillWord() {
    if (!activeFillWord) return;
    var block = activeFillWord.closest(".combination-block");
    if (block) clearHighlights(block);
    activeFillWord = null;
  }

  document.addEventListener("mouseover", function (e) {
    if (!canHover.matches) return;
    var row = e.target.closest(".fill-row");
    if (row !== activeFillRow) {
      clearFillRow();
      if (row) {
        var block = row.closest(".combination-block");
        var preview = block && block.querySelector(".combination-fill-preview");
        if (preview) {
          preview.textContent = row.dataset.phrase;
          block.classList.add("combination-block--fill-preview");
          activeFillRow = row;
        }
      }
    }

    var word = e.target.closest(".fill-word, .ending-chip");
    if (word !== activeFillWord) {
      clearFillWord();
      if (word) {
        activeFillWord = word;
        highlightLetters(word);
      }
    }
  });

  document.addEventListener("mouseleave", function () {
    clearFillRow();
    clearFillWord();
  });

  // Swapped-out elements can't receive mouseover-out; reset before any swap.
  document.addEventListener("htmx:beforeSwap", function () {
    clearFillRow();
    clearFillWord();
  });

  // -------------------------------------------------------------------------
  // Suggestion panel state, remembered per combination because each click
  // re-renders the block:
  // - "Kelime gizle" mode: pick a scope once, then clicking a word removes it
  //   (it presses that word's own ⊘ or ×).
  // - view: on small screens, ready solutions or single words.
  // -------------------------------------------------------------------------
  var panelState = {};
  function stateOf(ci) { return panelState[ci] || (panelState[ci] = { pruning: false, scope: "ban", view: null, unfolded: null, opened: {} }); }

  var GROUP_CAP = 16; // words shown per length until asked for more

  function uncap(list) {
    // Kept across re-renders, so hiding words one by one doesn't fold the group again.
    stateOf(blockIndex(list.closest(".combination-block"))).opened[list.parentNode.id] = true;
    list.classList.remove("suggestion-words--capped");
    var btn = list.querySelector(".btn-uncap");
    if (btn) btn.remove();
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest(".btn-uncap");
    if (!btn) return;
    var list = btn.parentNode;
    uncap(list);
    list.querySelectorAll(".word-chip")[GROUP_CAP].focus({ preventScroll: true });
  });

  // Dot the words that ready solutions use: those are known to lead somewhere.
  // `sort` also moves them to the front of their group, and shortens long groups.
  function markSolvers(sort) {
    document.querySelectorAll(".panel-suggestions[data-view]").forEach(function (panel) {
      var words = new Set();
      panel.querySelectorAll(".fill-word").forEach(function (w) { words.add(w.textContent); });
      panel.querySelectorAll(".word-chip").forEach(function (chip) {
        chip.classList.toggle("word-chip--solves", words.has(chip.textContent));
      });
      panel.classList.toggle("panel--solvers", !!panel.querySelector(".word-chip--solves"));
      var query = panel.querySelector(".suggestions-search input[type=search]");
      if (!sort || (query && query.value.trim())) return;
      panel.querySelectorAll("section.suggestion-group :is(.suggestion-words, .inflected-words)").forEach(function (list) {
        var forms = Array.from(list.querySelectorAll(".word-chip-form"));
        var first = forms.filter(function (f) { return f.querySelector(".word-chip--solves"); });
        if (first.length < forms.length) list.prepend.apply(list, first);
        if (list.matches(".inflected-words")) return; // the server sends few of those at a time
        if (forms.length <= GROUP_CAP + 4 || stateOf(blockIndex(panel.closest(".combination-block"))).opened[list.parentNode.id] || /^starters/.test(list.parentNode.id)) return;
        list.classList.add("suggestion-words--capped");
        if (list.querySelector(".btn-uncap")) return;
        var more = document.createElement("button");
        more.type = "button";
        more.className = "btn btn-load-more btn-uncap";
        more.textContent = "Daha fazla göster (" + (list.parentNode.dataset.total - GROUP_CAP) + ")";
        forms[forms.length - 1].parentNode.append(more);
      });
    });
  }
  document.addEventListener("click", function (e) {
    var toggle = e.target.closest(".fill-alts");
    if (!toggle) return;
    var open = toggle.parentNode.classList.toggle("fill-slot--open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  // "Harfleri diz" with a text that already has an empty attempt goes on with that one.
  if (/[?&]devam=1/.test(location.search)) {
    history.replaceState(null, "", location.pathname);
    document.addEventListener("DOMContentLoaded", function () {
      var note = document.createElement("p");
      note.className = "workspace-note";
      note.setAttribute("role", "status");
      // Gone with the first change; loading suggestions is not one.
      document.addEventListener("htmx:afterRequest", function (e) { if (e.detail.requestConfig.verb !== "get") note.remove(); });
      note.textContent = "Bu metinle boş bir denemen vardı, ondan devam ediyorsun.";
      document.querySelector(".workspace-header").append(note);
    });
  }

  function applyPanelState() {
    var blocks = document.querySelectorAll(".combination-block");
    for (var i = 0; i < blocks.length; i++) {
      var btn = blocks[i].querySelector(".btn-prune");
      var st = stateOf(blockIndex(blocks[i]));
      var fold = blocks[i].querySelector(".btn-fold-words");
      if (fold) {
        var chosen = fold.closest(".panel-chosen");
        // A finished anagram has no suggestions to make room for, unless it is long.
        var unfolded = st.unfolded === null ? !!blocks[i].querySelector(".panel-done") && !chosen.matches(".panel-chosen--many") : st.unfolded;
        chosen.classList.toggle("panel-chosen--folded", !unfolded);
        fold.setAttribute("aria-expanded", unfolded);
        fold.firstElementChild.textContent = unfolded ? "Listeyi kapat" : "Kelimeleri düzenle";
      }
      if (!btn) continue;
      var panel = blocks[i].querySelector(".panel-suggestions");
      panel.classList.toggle("panel--pruning", st.pruning);
      // Until the user picks a tab: solutions when there are any, else words.
      var lazy = panel.querySelector(".fill-section--lazy");
      var more = panel.querySelector(".fill-section[data-more]"); // the search stopped early
      var solutions = panel.querySelectorAll(".fill-row").length;
      var wait = panel.querySelector(".fill-section[data-wait]"); // nothing to count yet, and why
      // (With no words left either, the solutions side says what to take out.)
      var view = st.view || (lazy || solutions || (wait && !panel.querySelector(".word-chip")) ? "fill" : "words");
      panel.dataset.view = view;
      panel.querySelector(".fill-total").classList.toggle("fill-total--wait", !!wait);
      panel.querySelector(".fill-total").textContent = lazy ? "" : wait ? "(" + wait.dataset.wait + ")" : "(" + solutions + (more ? "+" : "") + ")";
      btn.setAttribute("aria-pressed", st.pruning);
      var query = panel.querySelector(".suggestions-search input[type=search]");
      btn.disabled = !st.pruning && !lazy && !(query && query.value) && !panel.querySelector(".word-chip, .fill-word");
      panel.querySelector('.prune-scope [value="' + st.scope + '"]').checked = true;
      var views = panel.querySelectorAll(".view-switch button");
      for (var v = 0; v < views.length; v++) views[v].setAttribute("aria-pressed", views[v].dataset.view === view);
    }
    markSolvers(true);
    markPinned();
  }

  applyPanelState();

  // An opened block loads its solutions at once, even while the other tab hides them.
  document.addEventListener("toggle", function (e) {
    var lazy = e.target.matches(".combination-block[open]") && e.target.querySelector(".fill-section--lazy");
    if (lazy) htmx.trigger(lazy, "intersect");
  }, true);

  document.addEventListener("click", function (e) {
    var short = e.target.closest(".btn-short-words");
    if (!short) return;
    var groups = short.closest(".suggestion-groups");
    groups.querySelectorAll(".suggestion-group--short").forEach(function (g) { g.hidden = false; });
    var first = groups.querySelector(".suggestion-group--short .word-chip");
    short.remove();
    first.focus({ preventScroll: true });
  });

  document.addEventListener("click", function (e) {
    var jump = e.target.closest(".length-jump");
    if (!jump) return;
    var short = jump.closest(".suggestion-groups").querySelector(".btn-short-words");
    if (short) short.remove();
    var shown = jump.dataset.groups.split(" ");
    jump.closest(".suggestion-groups").querySelectorAll(".suggestion-group").forEach(function (g) { g.hidden = !shown.includes(g.id); });
    if (shown.length === 1) { // one length asked for: no need to keep it short
      var only = document.querySelector("#" + shown[0] + " .suggestion-words");
      if (only) uncap(only);
    }
    jump.parentNode.querySelectorAll(".length-jump").forEach(function (b) { b.setAttribute("aria-pressed", String(b === jump)); });
    // Chosen from the pinned bar, far down the list: start the new list at its top.
    var first = jump.closest(".suggestion-groups").querySelector(".suggestion-group:not([hidden])");
    var gap = first ? first.getBoundingClientRect().top - jump.parentNode.getBoundingClientRect().bottom : 0;
    if (gap < 0) window.scrollBy(0, gap - 8);
  });

  // Small screens: pressing the words in the header opens them for editing, not
  // the whole block shut (the arrow still does that).
  document.addEventListener("click", function (e) {
    var phrase = e.target.closest(".combination-block[open] > .combination-header .combination-preview[data-char-map], .panel-chosen--folded .chosen-word-text");
    var fold = phrase && phrase.closest(".combination-block").querySelector(".btn-fold-words");
    if (!fold || !fold.getClientRects().length) return;
    e.preventDefault();
    fold.click();
  });

  document.addEventListener("click", function (e) {
    var btn = e.target.closest(".btn-prune, .view-switch button, .btn-fold-words");
    if (!btn) return;
    var st = stateOf(blockIndex(btn.closest(".combination-block")));
    if (btn.matches(".btn-fold-words")) st.unfolded = btn.getAttribute("aria-expanded") !== "true";
    else if (btn.dataset.view) st.view = btn.dataset.view;
    else st.pruning = !st.pruning;
    applyPanelState();
  });

  document.addEventListener("change", function (e) {
    if (e.target.closest(".prune-scope")) stateOf(blockIndex(e.target.closest(".combination-block"))).scope = e.target.value;
  });

  // Searching is about words, so show them.
  document.addEventListener("input", function (e) {
    if (!e.target.closest(".suggestions-search") || !e.target.value.trim()) return;
    stateOf(blockIndex(e.target.closest(".combination-block"))).view = "words";
    applyPanelState();
  });

  // Capture phase: runs before HTMX would add the word.
  document.addEventListener("click", function (e) {
    var word = e.target.closest(".panel--pruning :is(.word-chip, .fill-word)");
    if (!word) return;
    e.preventDefault();
    e.stopPropagation();
    var scope = stateOf(blockIndex(word.closest(".combination-block"))).scope;
    word.parentNode.querySelector(scope === "hide" ? ".btn-hide" : ".btn-ban").click();
  }, true);

  // -------------------------------------------------------------------------
  // One change at a time. Every response replaces the block, so the answer to a
  // second request sent meanwhile would go to a block that is no longer there.
  // Presses made while a change is under way wait for the new block.
  // -------------------------------------------------------------------------
  var saving = false;
  var waiting = [];   // functions
  var goOn = function () { if (waiting.length) waiting.shift()(); };
  var lastPress = "";
  var HELD = ".word-chip, .fill-word, .fill-all, .btn-step-back, .btn-ban, .btn-hide, .hidden-word-chip, .btn-remove, .btn-move-up, .btn-move-down, [data-to]";

  /** Add a word once the change under way is done; `fits`: only if its letters are still there. */
  function chooseLater(block, word, fits) {
    var ci = blockIndex(block);
    var url = "/attempts/" + encodeURIComponent(block.querySelector(".panel-chosen").dataset.attemptId) + "/choose";
    waiting.push(function () {
      var count = function () { return document.querySelectorAll("#combination-" + ci + " .chosen-word-item").length; };
      var before = count();
      htmx.ajax("POST", url, { target: "#combination-" + ci, swap: "outerHTML", values: fits ? { word: word, ci: ci, fits: 1 } : { word: word, ci: ci } })
        .then(function () { if (count() === before) toast("“" + word + "” için yeterli harf kalmadı."); });
    });
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest(".combination-block button");
    // While pruning, a word passes its press on to its own ⊘ or ×.
    if (!btn || !btn.matches(HELD) || (btn.matches(".word-chip, .fill-word") && btn.closest(".panel--pruning"))) return;
    var nameOf = function (b) { return b.dataset.to ? b.dataset.from + " → " + b.dataset.to : b.className.replace(" is-waiting", "") + b.getAttribute("aria-label") + b.textContent; };
    var name = nameOf(btn);
    var again = name === lastPress && !btn.matches(".btn-move-up, .btn-move-down"); // a double click
    lastPress = name;
    if (!saving) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (again) return;
    btn.classList.add("is-waiting");
    var block = btn.closest(".combination-block");
    if (btn.matches(".word-chip")) return chooseLater(block, btn.form.elements.word.value, true);
    if (btn.matches(".fill-word, .fill-all")) return chooseLater(block, JSON.parse(btn.getAttribute("hx-vals")).word, true);
    waiting.push(function () {
      var buttons = Array.from(document.querySelectorAll("#" + block.id + " button"));
      var same = buttons.find(function (b) { return nameOf(b) === name; });
      // "renkli", then "renkler" for the same "renk": the word has another ending by now.
      if (!same && btn.dataset.to) same = buttons.find(function (b) { return b.dataset.to === btn.dataset.to && b.dataset.i === btn.dataset.i; });
      if (same) return same.click();
      if (btn.dataset.to) toast("“" + btn.dataset.from + "” yerine “" + btn.dataset.to + "” konamadı.");
      goOn(); // no request, so nothing else would
    });
  }, true);

  // Enter in the search field, or its "ekle" button.
  document.addEventListener("submit", function (e) {
    var block = saving && e.target.closest(".combination-block");
    var field = block && (e.target.elements.word || e.target.elements.q);
    if (!field) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (field.value.trim()) chooseLater(block, field.value.trim(), false);
  }, true);

  document.addEventListener("htmx:beforeRequest", function (e) {
    var target = e.detail.target;
    if (e.detail.requestConfig.verb === "get" || !target || !target.matches(".combination-block, .combinations-container")) return;
    if (saving) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    saving = true;
    var xhr = e.detail.xhr;
    xhr.addEventListener("loadend", function () {
      if (xhr.status < 200 || xhr.status >= 400) waiting = [];
      // Once htmx has settled the new block: only then do its buttons work.
      setTimeout(function () {
        saving = false;
        lastPress = "";
        goOn();
      }, htmx.config.defaultSettleDelay);
    });
  }, true);

  // -------------------------------------------------------------------------
  // After a block is re-rendered: keep the user's place and say what changed
  // -------------------------------------------------------------------------
  var refocus = null; // { block, selector, index }
  var undone = null;  // refocus for the block an undo re-renders
  var removed = null; // { index, word } just taken out
  var undo = null;    // { ci, words } before the last added word
  var swapped = null; // { ci, words, from, to } before the last ending
  var CONTROLS = [".suggestions-search input[type=search]", ".btn-move-up", ".btn-move-down", ".btn-edit-word", ".btn-remove", ".word-chip",
    ".fill-all", ".fill-word", ".btn-ban", ".btn-hide", ".hidden-word-chip", "[data-to]"];

  document.addEventListener("htmx:beforeRequest", function (e) {
    var target = e.detail.target;
    var active = document.activeElement;
    var block = active && active.closest(".combination-block");
    refocus = undo = removed = swapped = null;
    var ending = e.detail.elt.closest("[data-to]");
    if (ending) {
      var from = ending.closest(".combination-block");
      swapped = { ci: blockIndex(from), words: getWordsFromPanel(from.querySelector(".panel-chosen")), from: ending.dataset.from, to: ending.dataset.to };
    }
    var gone = e.detail.requestConfig.verb === "delete" && e.detail.elt.closest(".chosen-word-item");
    if (gone) removed = { index: parseInt(gone.dataset.index, 10), word: gone.querySelector(".chosen-word-text").textContent };
    if (!block || !target || !(target === block || target.classList.contains("combinations-container"))) return;

    if (/\/choose$/.test(e.detail.requestConfig.path)) {
      undo = { ci: blockIndex(block), words: getWordsFromPanel(block.querySelector(".panel-chosen")) };
    }
    if (active.matches(".chosen-word-edit-input")) {
      refocus = { block: block.id, selector: ".btn-edit-word", index: parseInt(active.closest(".chosen-word-item").dataset.index, 10) };
      return;
    }
    if (!active.matches(".suggestions-search input[type=search], :focus-visible")) {
      // By pointer: near the change, but never into the field (it would open the keyboard).
      refocus = { block: block.id, selector: ".btn-cta", index: 0, first: [".combination-header", ".view-switch [aria-pressed=true]"] };
      return;
    }
    refocus = { block: block.id, selector: ".combination-header", index: 0 };
    for (var i = 0; i < CONTROLS.length; i++) {
      if (!active.matches(CONTROLS[i])) continue;
      refocus.selector = CONTROLS[i];
      refocus.index = Array.prototype.indexOf.call(block.querySelectorAll(CONTROLS[i]), active);
    }
    // A moved word takes its focus along.
    if (/^\.btn-move-/.test(refocus.selector)) {
      var other = refocus.selector === ".btn-move-up" ? ".btn-move-down" : ".btn-move-up";
      var row = parseInt(active.closest(".chosen-word-item").dataset.index, 10) + (other === ".btn-move-down" ? -1 : 1);
      var inRow = '.chosen-word-item[data-index="' + row + '"] ';
      // The same arrow again, or the way back once the word is at the end.
      refocus.first = [inRow + refocus.selector, inRow + other];
    }
  });

  // Content of a closed <details> still has boxes, so ask for visibility itself.
  function isShown(el) {
    return el.checkVisibility ? el.checkVisibility({ contentVisibilityAuto: true }) : el.getClientRects().length > 0;
  }

  function restoreFocus() {
    var block = refocus && document.getElementById(refocus.block);
    if (block) {
      var same = block.querySelectorAll(refocus.selector);
      var next = same[Math.min(refocus.index, same.length - 1)];
      // Same control, else another of its kind, else the next thing to do.
      var el = (refocus.first || []).map(function (c) { return block.querySelector(c); }).concat(next, Array.from(same), [".btn-cta", ".suggestions-search input[type=search]", ".combination-header"].map(function (c) { return block.querySelector(c); }))
        .find(function (c) { return c && isShown(c); });
      if (el) el.focus({ preventScroll: true });
    }
    refocus = null;
  }

  // A deleted combination takes its focused button with it.
  document.addEventListener("htmx:afterSettle", function (e) {
    var request = e.detail.requestConfig;
    if (!request || request.verb !== "delete" || !/\/combinations\/\d+$/.test(request.path)) return;
    document.querySelector(".combination-header").focus({ preventScroll: true });
  });

  // A new combination takes over: fold the others and go to it.
  document.addEventListener("htmx:afterSettle", function (e) {
    var btn = e.detail.requestConfig && e.detail.requestConfig.elt;
    if (!btn || !btn.classList.contains("btn-add-combination")) return;
    var blocks = document.querySelectorAll(".combination-block");
    var added = blocks[blocks.length - 1];
    for (var i = 0; i < blocks.length - 1; i++) blocks[i].open = false;
    added.scrollIntoView({ block: "nearest" });
    // On touch the keyboard would cover the suggestions.
    var touch = matchMedia("(pointer: coarse), (max-width: 1000px)").matches;
    added.querySelector(touch ? ".combination-header" : ".suggestions-search input[type=search]").focus({ preventScroll: true });
  });

  document.addEventListener("input", function (e) {
    if (e.target.id !== "attempt-filter") return;
    var q = e.target.value.trim().toLocaleLowerCase("tr-TR");
    var cards = document.querySelectorAll(".attempt-card");
    var shown = 0;
    for (var i = 0; i < cards.length; i++) {
      cards[i].hidden = !cards[i].querySelector(".attempt-card-link").textContent.toLocaleLowerCase("tr-TR").includes(q);
      if (!cards[i].hidden) shown++;
    }
    document.querySelector(".attempts-list .section-note").textContent = (q ? shown + " / " : "") + cards.length + " deneme";
    var none = document.querySelector(".attempts-none");
    none.hidden = shown > 0;
    none.textContent = "“" + e.target.value.trim() + "” geçen deneme yok.";
    document.querySelector(".attempt-items").hidden = shown === 0;
  });

  document.addEventListener("htmx:afterSettle", function (e) {
    var t = e.detail.target;
    // Sergile: into the title field when the form opens, onto the result when it's done.
    if (/^reveal-slot-/.test(t.id)) {
      var next = t.querySelector("[name=title], .reveal-created .btn, .reveal-error .btn");
      if (next) next.focus();
      return;
    }
    // New search results or one more page of words: mark those too.
    // (With the search cleared, the list is back to how it first was.)
    if (t.closest(".suggestion-groups") || e.detail.elt.closest(".suggestion-groups")) markSolvers(!!t.closest(".suggestion-groups") && !/[?&]page=/.test(e.detail.requestConfig.path));
    var single = /^combination-\d+$/.test(t.id);
    if (!single && !t.classList.contains("combinations-container")) return;
    // A look at the empty solutions tab shouldn't stick after the next word.
    if (single && (stateOf(blockIndex(t)).view === "fill" || !document.querySelector("#" + t.id + " .word-chip"))) stateOf(blockIndex(t)).view = null;
    applyPanelState();
    // "Geri al" sits outside the block, so say where to continue.
    if (undone) refocus = undone;
    undone = null;
    restoreFocus();
    // Whatever an earlier "Geri al" referred to has changed since.
    if (toastAction) hideToast();
    announcePrune(e.detail.requestConfig, t);
    if (!single) return;

    var block = document.getElementById(t.id);
    var status = block.querySelector(".combination-status");
    document.getElementById("live-status").textContent = status ? status.textContent : "";
    if (removed) {
      var back = removed;
      var from = blockIndex(block);
      toast("“" + back.word + "” çıkarıldı", { label: "Geri al", focus: { block: block.id, selector: ".btn-edit-word", index: back.index }, run: function () {
        var panel = document.getElementById("chosen-words-" + from);
        var words = getWordsFromPanel(panel);
        words.splice(back.index, 0, back.word);
        submitWords(panel, words);
      } });
    }
    if (swapped) {
      var before = swapped;
      toast("“" + before.from + "” yerine “" + before.to + "”", { label: "Geri al", focus: { block: block.id, selector: "[data-to]", index: 0 }, run: function () {
        submitWords(document.getElementById("chosen-words-" + before.ci), before.words);
      } });
    }
    // Deep in the list the phrase is off screen: confirm there, with a way back.
    if (undo && block.querySelector(".combination-header").getBoundingClientRect().bottom < 0) {
      var count = undo.words.length;
      var ci = undo.ci;
      var added = getWordsFromPanel(block.querySelector(".panel-chosen")).slice(count);
      toast("“" + added.join(" ") + "” eklendi", { label: "Geri al", focus: { block: block.id, selector: ".word-chip", index: 0 }, run: function () {
        var panel = document.getElementById("chosen-words-" + ci);
        var words = getWordsFromPanel(panel);
        words.splice(count, added.length);
        submitWords(panel, words);
      } });
      settleScroll(block);
    }
    undo = null;
  });

  // The list just got shorter: always continue from its top, instead of
  // wherever the page happens to end up.
  function settleScroll(block) {
    var list = block.querySelector(".panel-suggestions");
    if (list.classList.contains("panel-done")) return block.scrollIntoView({ block: "start" });
    var bar = block.querySelector(".panel-remaining");
    var sticky = getComputedStyle(bar).position === "sticky";
    list.style.minHeight = innerHeight + "px";
    var go = function () { scrollBy({ top: list.getBoundingClientRect().top - (sticky ? bar.offsetHeight : 0), behavior: "instant" }); };
    go();
    markPinned(); // the bar gains a line once pinned
    go();
  }

  function announcePrune(request, target) {
    var kind = request && request.verb === "post" && /\/(ban|hide)$/.exec(request.path);
    if (!kind) return;
    var word = request.parameters.word;
    toast("“" + word + "” " + (kind[1] === "ban" ? "burada gizlendi" : "her yerde gizlendi"), { label: "Geri al", focus: { block: target.id || "combination-0", selector: ".btn-prune", index: 0 }, run: function () {
      var chips = document.querySelectorAll('.hidden-word-chip[hx-delete$="/' + kind[1] + '"]');
      for (var i = 0; i < chips.length; i++) if (chips[i].textContent === word) return chips[i].click();
    } });
  }

  // After a swap another word lies under the resting pointer: offer nothing to
  // do with it (ban, prune) until the pointer moves.
  document.addEventListener("htmx:afterSettle", function () {
    document.body.classList.add("pointer-resting");
    document.addEventListener("pointermove", function () { document.body.classList.remove("pointer-resting"); }, { once: true });
  });

  // Small screens: a row of words too long to show starts at its newest one.
  function showNewestWord() {
    document.querySelectorAll(".panel-chosen--folded .chosen-words-list").forEach(function (l) {
      l.classList.remove("is-long");
      if (l.scrollWidth <= l.clientWidth) return;
      l.classList.add("is-long");
      l.scrollLeft = l.scrollWidth;
    });
  }
  document.addEventListener("htmx:afterSettle", showNewestWord);
  document.addEventListener("click", function (e) { if (e.target.closest(".btn-fold-words")) showNewestWord(); });
  showNewestWord();

  // Small screens: name the phrase in the letters bar only while it is pinned.
  function markPinned() {
    var bars = document.querySelectorAll(".combination-block[open] .panel-remaining");
    for (var i = 0; i < bars.length; i++) {
      bars[i].classList.toggle("panel-remaining--pinned", bars[i].getBoundingClientRect().top < 1);
      bars[i].closest(".combination-block").style.setProperty("--pinned-height", bars[i].offsetHeight + "px");
    }
  }
  document.addEventListener("scroll", markPinned, { passive: true });

  // -------------------------------------------------------------------------
  // Failed requests: HTMX ignores them silently, so say something
  // -------------------------------------------------------------------------
  var toastTimer;
  var toastAction = null;
  function toast(msg, action) {
    var box = document.querySelector(".toast");
    if (!box) return;
    box.querySelector(".toast-text").textContent = msg;
    toastAction = action || null;
    var button = box.querySelector(".toast-action");
    button.hidden = !action;
    if (action) button.textContent = action.label;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 8000);
  }
  // The next thing done in the panel ends the last one's message.
  document.addEventListener("click", function (e) {
    if (!document.querySelector(".toast:not([hidden])")) return;
    if (e.target.closest(".btn-prune, .view-switch button, .length-jump, .btn-fold-words, .suggestions-search")) hideToast();
  });
  function hideToast() {
    toastAction = null;
    document.querySelector(".toast").hidden = true;
  }
  document.addEventListener("click", function (e) {
    if (!e.target.closest(".toast button")) return;
    var action = e.target.closest(".toast-action") && toastAction;
    hideToast();
    if (!action) return;
    undone = action.focus || null;
    action.run();
  });
  document.addEventListener("htmx:responseError", function (e) {
    var xhr = e.detail.xhr;
    var text = "";
    if (xhr.status < 500) {
      var doc = new DOMParser().parseFromString(xhr.responseText || "", "text/html");
      text = doc.querySelector("h1") ? "" : doc.body.textContent.trim();
    }
    toast(text || "İşlem tamamlanamadı. Sayfayı yenileyip tekrar dene.");
  });
  document.addEventListener("htmx:sendError", function () {
    toast("Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.");
  });

  // Styled replacement for window.confirm() on hx-confirm.
  document.addEventListener("htmx:confirm", function (e) {
    var dialog = document.querySelector(".confirm-dialog");
    if (!e.detail.question || !dialog || !dialog.showModal) return;
    e.preventDefault();
    dialog.querySelector("p").textContent = e.detail.question;
    dialog.querySelector("[value=ok]").textContent = e.detail.elt.dataset.confirmLabel || "Sil";
    dialog.returnValue = "cancel";
    dialog.onclose = function () { if (dialog.returnValue === "ok") e.detail.issueRequest(true); };
    dialog.showModal();
  });

  // -------------------------------------------------------------------------
  // Home: the typed text becomes tiles; until then a demo anagram plays once
  // -------------------------------------------------------------------------
  // Validation messages in the page's own voice instead of browser bubbles.
  document.addEventListener("invalid", function (e) {
    var box = e.target.id === "sourceText" ? document.getElementById("source-error")
      : e.target.closest(".mapping-form") && e.target.form.querySelector(".mapping-status");
    if (!box) return;
    e.preventDefault();
    box.textContent = e.target.validity.valueMissing ? "Önce bir metin yaz." : e.target.validationMessage;
    if (box.matches(".mapping-status")) box.className = "mapping-status mapping-status--error";
    e.target.setAttribute("aria-invalid", "true");
    e.target.focus();
  }, true);
  document.addEventListener("input", function (e) {
    if (e.target.removeAttribute) e.target.removeAttribute("aria-invalid");
    if (e.target.id === "sourceText") document.getElementById("source-error").textContent = "";
  });

  // A new attempt: start typing right away. (On touch the keyboard would cover the words.)
  if (matchMedia("(hover: hover) and (pointer: fine)").matches && document.activeElement === document.body && !document.querySelector(".chosen-word-item")) {
    var firstSearch = document.querySelector(".combination-block[open] .suggestions-search input[type=search]");
    if (firstSearch) firstSearch.focus({ preventScroll: true });
  }

  var hero = document.getElementById("hero-tiles");
  if (hero) {
    var caption = document.getElementById("hero-caption");
    var source = document.getElementById("sourceText");
    var demo = { html: hero.innerHTML, caption: caption.textContent };

    var renderHero = function () {
      var few = source.value && (source.value.match(/\p{L}/gu) || []).length < 2;
      source.setCustomValidity(few ? "En az iki harf yaz." : "");
      var words = source.value.trim().toLocaleUpperCase("tr-TR").split(/\s+/).filter(Boolean);
      var letters = (source.value.match(/\p{L}/gu) || []).length;
      hero.classList.toggle("hero-tiles--mid", letters > 10 && letters <= 18);
      hero.classList.toggle("hero-tiles--long", letters > 18);
      if (!words.length) {
        hero.innerHTML = demo.html;
        caption.textContent = demo.caption;
        return;
      }
      hero.innerHTML = words.map(function (w) {
        return '<span class="tile-word">' + Array.from(w).map(function (ch) {
          return '<span class="stone' + (/\p{L}/u.test(ch) ? "" : " stone--idle") + '">' + escapeHtmlJs(ch) + "</span>";
        }).join("") + "</span>";
      }).join("");
      caption.textContent = letters + " harf";
    };

    source.addEventListener("input", renderHero);
    document.addEventListener("click", function (e) {
      var ex = e.target.closest(".example");
      if (!ex) return;
      source.value = ex.dataset.example;
      renderHero();
      source.form.requestSubmit();
    });
    if (source.value) renderHero(); // restored by the browser on Back

    var stones = hero.querySelectorAll("[data-from]");
    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var seen = true;
    try { seen = !!sessionStorage.getItem("anagramci:acilis"); sessionStorage.setItem("anagramci:acilis", "1"); } catch (e) {}
    if (stones.length && !still && !seen) {
      var spots = Array.prototype.map.call(stones, function (s) { return s.getBoundingClientRect(); });
      stones.forEach(function (s, i) {
        var from = spots[parseInt(s.dataset.from, 10)];
        var offset = "translate(" + (from.left - spots[i].left) + "px," + (from.top - spots[i].top) + "px)";
        // Shrunk to half size and passing in two lanes, so letters never cover each other for long.
        var lane = (i % 2 ? 1 : -1) * spots[i].height * 0.27;
        var at = function (t) { return "translate(" + (from.left - spots[i].left) * (1 - t) + "px," + lane + "px) scale(0.5)"; };
        s.animate([{ transform: offset }, { transform: at(0.1), offset: 0.25 }, { transform: at(0.9), offset: 0.75 }, { transform: "none" }],
          { duration: 600, delay: 250 + i * 25, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "backwards" });
      });
    }
  }

  // -------------------------------------------------------------------------
  // Settings: letter mapping editor
  // -------------------------------------------------------------------------
  function markMappingDirty(form) {
    var status = form.querySelector(".mapping-status");
    var pairs = Array.from(form.querySelectorAll(".mapping-pair"), function (p) {
      return Array.from(p.querySelectorAll("input"), function (f) { return f.value.trim(); });
    }).filter(function (p) { return p.join(""); });
    var dirty = JSON.stringify(pairs) !== form.dataset.saved; // undone by hand counts as saved
    status.textContent = dirty ? "Kaydedilmemiş değişiklik var" : "";
    status.classList.toggle("mapping-status--dirty", dirty);
    status.classList.remove("mapping-status--error");
  }

  document.addEventListener("input", function (e) {
    var form = e.target.closest(".mapping-form");
    if (!form) return;
    markMappingDirty(form);
    // Half-filled pairs block the save; fully empty ones are just ignored.
    var pair = e.target.closest(".mapping-pair");
    var fields = pair ? pair.querySelectorAll("input") : [];
    if (pair) showUsage(form, pair);
    var filled = Array.prototype.some.call(fields, function (f) { return f.value.trim(); });
    for (var i = 0; i < fields.length; i++) {
      fields[i].setCustomValidity(filled && !fields[i].value.trim() ? "Bu harfi de yaz ya da eşleşmeyi kaldır." : "");
    }
    if (filled && fields[0].value.trim() === fields[1].value.trim()) {
      fields[1].setCustomValidity("Bir harf zaten kendisi sayılır, başka bir harf yaz.");
      fields[1].reportValidity(); // shown next to the buttons by the "invalid" listener
    }
    checkTwice(form);
  });

  // The words a mapping reaches, as soon as its letters are typed.
  function showUsage(form, pair) {
    var note = pair.querySelector(".mapping-usage");
    var letters = Array.from(pair.querySelectorAll("input"), function (f) { return f.value.trim(); });
    var asked = note.dataset.asked = letters.join("");
    if (!letters[0] || !letters[1] || letters[0] === letters[1]) { note.textContent = ""; return; }
    fetch(form.getAttribute("hx-put") + "/usage?letter=" + encodeURIComponent(letters[0]))
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (text) { if (note.dataset.asked === asked) note.innerHTML = text; }, function () { /* only a preview */ });
  }

  // A letter can only stand for one other letter.
  function checkTwice(form) {
    var seen = {};
    form.querySelectorAll(".mapping-pair").forEach(function (pair) {
      var from = pair.querySelector("[name=from]");
      var letter = from.value.trim().toLocaleLowerCase("tr-TR");
      var twice = letter && seen[letter];
      if (letter) from.setCustomValidity(twice ? "“" + letter + "” için zaten bir eşleşme var." : "");
      if (twice) {
        var note = pair.querySelector(".mapping-usage");
        note.dataset.asked = ""; // drops a preview still on its way
        note.textContent = "";
        from.reportValidity();
      }
      else if (from.validity.valid) from.removeAttribute("aria-invalid"); // the other one is gone
      if (letter) seen[letter] = true;
    });
  }

  // One letter per box: typing it moves on to the other box.
  document.addEventListener("input", function (e) {
    if (!e.target.matches(".mapping-input[name=from]") || e.isComposing || !e.target.value) return;
    var to = e.target.closest(".mapping-pair").querySelector("[name=to]");
    to.select();
    if (!to.value) to.dataset.jumped = "1";
  });
  // Tab out of habit, right after that jump, would skip the second box: ignore it once.
  document.addEventListener("keydown", function (e) {
    if (!e.target.matches || !e.target.matches(".mapping-input[name=to]")) return;
    if (e.key === "Tab" && !e.shiftKey && e.target.dataset.jumped && !e.target.value) e.preventDefault();
    delete e.target.dataset.jumped;
  });

  document.addEventListener("click", function (e) {
    var form = e.target.closest(".mapping-form");
    if (!form) return;
    var pairs = form.querySelector(".mapping-pairs");
    if (e.target.closest(".mapping-remove")) {
      var gone = e.target.closest(".mapping-pair");
      var next = gone.nextElementSibling;
      gone.remove();
      markMappingDirty(form);
      checkTwice(form);
      var was = Array.from(gone.querySelectorAll("input"), function (f) { return f.value.trim(); });
      if (was[0] && was[1]) toast("“" + was.join(" → ") + "” kaldırıldı", { label: "Geri al", run: function () {
        if (!pairs.isConnected) return; // saved meanwhile
        pairs.insertBefore(gone, next && next.isConnected ? next : null);
        markMappingDirty(form);
        checkTwice(form);
        gone.querySelector(".mapping-remove").focus();
      } });
      form.querySelector("#add-pair-btn").focus();
    } else if (e.target.closest("#add-pair-btn")) {
      var empty = pairs.querySelector(".empty-state");
      if (empty) empty.remove();
      pairs.appendChild(form.querySelector("template").content.cloneNode(true));
      pairs.lastElementChild.querySelector("input").focus();
    }
  });

  window.addEventListener("beforeunload", function (e) {
    if (document.querySelector(".mapping-status--dirty")) e.preventDefault();
  });
})();
