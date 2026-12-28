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
    const sources = video.querySelectorAll("source[data-src]");
    if (sources.length) {
      sources.forEach((srcEl) => {
        srcEl.src = srcEl.dataset.src;
        srcEl.removeAttribute("data-src");
      });
      video.load();
    }
  }

  function pauseProgrammatically(video) {
    const state = states.get(video);
    if (!state) return;
    state.wantPlay = false;
    state.gen += 1;
    if (video.paused) return;
    state.programmaticPause = true;
    video.pause();
    state.programmaticPause = false;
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
          if (
            (!state.wantPlay || !state.isIntersecting || document.hidden || state.userPaused) &&
            !video.paused
          ) {
            state.programmaticPause = true;
            video.pause();
            state.programmaticPause = false;
          } else if (myGen !== state.gen && state.wantPlay && video.paused) {
            requestPlay(video);
          }
        },
        () => {
          if (state.playingPromise === promise) state.playingPromise = null;
        }
      );
    }
  }

  videos.forEach((video) => {
    const hasDeferredSource = video.querySelector("source[data-src]") !== null;
    states.set(video, {
      gen: 0,
      hydrated: !hasDeferredSource && !video.dataset.poster,
      isIntersecting: false,
      wantPlay: false,
      playingPromise: null,
      programmaticPause: false,
      userPaused: false,
    });

    video.addEventListener("play", () => {
      const state = states.get(video);
      if (!state) return;
      if (!state.isIntersecting || document.hidden) {
        state.wantPlay = false;
        state.programmaticPause = true;
        video.pause();
        state.programmaticPause = false;
        return;
      }
      state.userPaused = false;
    });

    video.addEventListener("pause", () => {
      const state = states.get(video);
      if (!state) return;
      if (!state.programmaticPause && state.isIntersecting && !document.hidden && !video.ended) {
        state.userPaused = true;
      }
    });
  });

  if (!("IntersectionObserver" in window)) {
    videos.forEach((video) => {
      const state = states.get(video);
      state.isIntersecting = true;
      requestPlay(video);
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
})();
