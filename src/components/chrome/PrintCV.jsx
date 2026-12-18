// What comes out when someone prints this page from the browser. An interactive,
// WebGL-heavy page does not print into anything useful, so on paper it is
// replaced by a short card that says how to get the real CV.
//
// The CV itself is no longer published here: it carries a phone number, and a
// file on a public site can be downloaded by anyone. It goes out on request.
export function PrintCV() {
  return (
    <div className="print-fallback" aria-hidden="true">
      <h1>Peter Monev</h1>
      <p className="print-fallback-role">Junior Full-Stack Web Developer</p>
      <p>
        This is an interactive résumé and does not print well. The full CV is
        sent on request.
      </p>
      <p>
        monevpeter@gmail.com · Sofia, Bulgaria · github.com/PeterMonev ·
        linkedin.com/in/peter-monev-22582b248
      </p>
    </div>
  );
}
