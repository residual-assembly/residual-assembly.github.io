(() => {
  const burger = document.querySelector(".navbar-burger");
  const menu = document.querySelector(".navbar-menu");
  if (burger && menu) {
    burger.addEventListener("click", () => {
      const active = burger.classList.toggle("is-active");
      menu.classList.toggle("is-active", active);
      burger.setAttribute("aria-expanded", String(active));
    });
  }

  const dropdown = document.querySelector(".navbar-item.has-dropdown");
  const dropdownBtn = dropdown ? dropdown.querySelector("button.navbar-link") : null;
  if (dropdown && dropdownBtn) {
    dropdownBtn.addEventListener("click", () => {
      const open = dropdown.classList.toggle("is-open");
      dropdownBtn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && dropdown.classList.contains("is-open")) {
        dropdown.classList.remove("is-open");
        dropdownBtn.setAttribute("aria-expanded", "false");
        dropdownBtn.focus();
      }
    });
  }

  const videos = Array.from(document.querySelectorAll("video"));
  if (!videos.length) return;

  const states = new WeakMap();

  function hydrate(video) {
    const state = states.get(video);
    if (!state || state.hydrated) return;
    state.hydrated = true;
    if (video.dataset.poster) {
      video.poster = video.dataset.poster;
      video.removeAttribute("data-poster");
    }
    let changed = false;
    if (video.dataset.src) {
      video.src = video.dataset.src;
      video.removeAttribute("data-src");
      changed = true;
    }
    const sources = video.querySelectorAll("source[data-src]");
    if (sources.length) {
      sources.forEach((srcEl) => {
        srcEl.src = srcEl.dataset.src;
        srcEl.removeAttribute("data-src");
      });
      changed = true;
    }
    if (changed) video.load();
  }

  function pauseProgrammatically(video) {
    const state = states.get(video);
    if (!state) return;
    state.wantPlay = false;
    state.gen += 1;
    if (video.paused) return;
    state.pendingProgrammaticPauses += 1;
    video.pause();
  }

  function requestPlay(video) {
    const state = states.get(video);
    if (!state || !state.isIntersecting || document.hidden || state.userPaused) {
      return;
    }
    hydrate(video);
    state.wantPlay = true;
    if (state.playingPromise || !video.paused) return;
    const myGen = ++state.gen;
    const promise = video.play();
    if (promise && typeof promise.then === "function") {
      state.playingPromise = promise;
      promise.then(
        () => {
          if (state.playingPromise === promise) state.playingPromise = null;
          state.abortRetries = 0;
          if (
            (!state.wantPlay || !state.isIntersecting || document.hidden || state.userPaused) &&
            !video.paused
          ) {
            state.pendingProgrammaticPauses += 1;
            video.pause();
          } else if (myGen !== state.gen && state.wantPlay && video.paused) {
            requestPlay(video);
          }
        },
        (err) => {
          if (state.playingPromise === promise) state.playingPromise = null;
          if (
            err &&
            err.name === "AbortError" &&
            state.abortRetries < 2 &&
            state.wantPlay &&
            state.isIntersecting &&
            !document.hidden &&
            !state.userPaused &&
            video.paused
          ) {
            state.abortRetries += 1;
            queueMicrotask(() => requestPlay(video));
          }
        }
      );
    }
  }

  videos.forEach((video) => {
    const hasDeferredSource =
      Boolean(video.dataset.src) || video.querySelector("source[data-src]") !== null;
    states.set(video, {
      gen: 0,
      hydrated: !hasDeferredSource && !video.dataset.poster,
      isIntersecting: false,
      wantPlay: false,
      playingPromise: null,
      pendingProgrammaticPauses: 0,
      abortRetries: 0,
      userPaused: false,
    });

    video.addEventListener("play", () => {
      const state = states.get(video);
      if (!state) return;
      if (!state.isIntersecting || document.hidden) {
        pauseProgrammatically(video);
        return;
      }
      state.userPaused = false;
    });

    video.addEventListener("pause", () => {
      const state = states.get(video);
      if (!state) return;
      if (state.pendingProgrammaticPauses > 0) {
        state.pendingProgrammaticPauses -= 1;
        return;
      }
      if (state.isIntersecting && !document.hidden && !video.ended) {
        state.userPaused = true;
      }
    });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      videos.forEach((video) => pauseProgrammatically(video));
    } else {
      videos.forEach((video) => {
        const state = states.get(video);
        if (state && state.isIntersecting && !state.userPaused) {
          requestPlay(video);
        }
      });
    }
  });

  if (!("IntersectionObserver" in window)) {
    videos.forEach((video) => {
      const state = states.get(video);
      state.isIntersecting = true;
      if (!document.hidden) {
        requestPlay(video);
      }
    });
    return;
  }

  const hydrateObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        hydrate(entry.target);
        hydrateObserver.unobserve(entry.target);
      });
    },
    { rootMargin: "200px 0px", threshold: 0 }
  );

  const playObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const video = entry.target;
        const state = states.get(video);
        if (!state) return;
        state.isIntersecting = entry.isIntersecting;
        if (entry.isIntersecting) {
          state.abortRetries = 0;
          requestPlay(video);
        } else {
          pauseProgrammatically(video);
        }
      });
    },
    { threshold: 0.1 }
  );

  videos.forEach((video) => {
    const state = states.get(video);
    if (!state.hydrated) {
      hydrateObserver.observe(video);
    }
    playObserver.observe(video);
  });
})();
