const fs = require('fs');
const vm = require('vm');

console.log('Loading Babel compiler...');
const babelCode = fs.readFileSync('babel.min.js', 'utf8');
const context = { window: {}, console: console };
vm.createContext(context);
vm.runInContext(babelCode, context);
const Babel = context.Babel || context.window.Babel;

console.log('Reading App.jsx...');
let src = fs.readFileSync('App.jsx', 'utf8');

// Strip out ES module import/export
src = src.replace(/import\s+React[^;]*;?/g, '');
src = src.replace(/export\s+default\s+function\s+App/g, 'function App');

console.log('Transforming with Babel classic preset...');
const transformed = Babel.transform(src, {
    presets: [
        ['react', { runtime: 'classic' }]
    ]
}).code;

const finalBundle = `// CodeQuest Mobile Standalone Precompiled Bundle
(function(window) {
    var React = window.React;
    var ReactDOM = window.ReactDOM;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useMemo = React.useMemo;
    var useRef = React.useRef;

    ${transformed}

    window.App = App;
})(typeof window !== 'undefined' ? window : this);
`;

fs.writeFileSync('app.bundle.js', finalBundle, 'utf8');
console.log('Saved app.bundle.js, size:', finalBundle.length, 'bytes');

// Copy directly to android assets
const assetPath = 'android/app/src/main/assets/app.bundle.js';
fs.writeFileSync(assetPath, finalBundle, 'utf8');
console.log('Saved', assetPath);

// Verify no top-level ES module import/export statements
if (/^\s*import\s+/m.test(finalBundle)) {
    throw new Error('Error: bundle still contains ES module import statement!');
}
if (/^\s*export\s+/m.test(finalBundle)) {
    throw new Error('Error: bundle still contains ES module export statement!');
}
console.log('Integrity check PASSED: Pure browser script ready!');
