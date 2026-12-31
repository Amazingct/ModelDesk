// The BrowserWindow hosts the tab bar. Each project renders in a WebContentsView.
module.exports = async function viewer(app) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const page = app.context().pages().find(p => p.url().startsWith('http://127.0.0.1:'));
    if (page) return page;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw Error('Project view did not open');
};
