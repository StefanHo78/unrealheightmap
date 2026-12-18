import 'tippy.js/dist/tippy.css';
import 'tippy.js/themes/light.css';
import './sass/main.scss';

import header from "./templates/header.html";
import footer from "./templates/footer.html";

import $ from "jquery";
import App from "./app";
import {mountBatchPanel} from "./batch/ui";
import {trackLinkClicks} from "./analytics";
import {mountForkNotice} from "./fork-notice";

$('body').prepend(header);
$('body').append(footer);
mountForkNotice(); // fork: "unofficial fork" notice in navbar and footer
trackLinkClicks();

document.addEventListener('DOMContentLoaded', () => {

  // Get all "navbar-burger" elements
  const $navbarBurgers = Array.prototype.slice.call(document.querySelectorAll('.navbar-burger'), 0);

  // Add a click event on each of them
  $navbarBurgers.forEach( (el : HTMLElement) => {
    el.addEventListener('click', () => {

      // Get the target from the "data-target" attribute
      const target = el.dataset.target;
      const $target = document.getElementById(target);

      // Toggle the "is-active" class on both the "navbar-burger" and the "navbar-menu"
      el.classList.toggle('is-active');
      $target.classList.toggle('is-active');

    });
  });

  const container : HTMLElement = document.getElementById('app');
  if (container) {
    const app = new App({container});
    //@ts-ignore
    window.app = app;
    // CSV batch tab (see src/batch/)
    mountBatchPanel(app.tabs.panel('batch'), app);

  }
});