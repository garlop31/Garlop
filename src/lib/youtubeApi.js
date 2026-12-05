/** Chargement unique de l'API YouTube IFrame (https://www.youtube.com/iframe_api). */

let promise = null;

export function loadYouTubeAPI() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (promise) return promise;

  promise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previous === 'function') previous();
      resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      promise = null; // permet de réessayer
      reject(new Error('Lecteur YouTube indisponible (réseau ?)'));
    };
    document.head.appendChild(script);
  });
  return promise;
}
