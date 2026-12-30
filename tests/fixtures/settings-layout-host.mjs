// A minimal DOM-backed Obsidian settings host, used only in Chromium tests.
let version = '1.13.0';
function parts(value) { return value.split('.').map(Number); }
export function requireApiVersion(required) {
  const current = parts(version), target = parts(required);
  for (let i = 0; i < 3; i++) if (current[i] !== target[i]) return current[i] > target[i];
  return true;
}
export function getLanguage() { return 'en'; }
export class Notice {}
export function installHelpers(view) {
  const proto = view.HTMLElement.prototype;
  proto.createEl = function(tag, cls) {
    const child = this.ownerDocument.createElement(tag);
    if (typeof cls === 'string') child.className = cls;
    this.appendChild(child);
    return child;
  };
  proto.createDiv = function(cls) { return this.createEl('div', cls); };
  proto.createSpan = function(cls) { return this.createEl('span', cls); };
  proto.empty = function() { this.replaceChildren(); };
  proto.addClass = function(cls) { this.classList.add(cls); };
}
export class PluginSettingTab { constructor(app) { this.containerEl = app.containerEl; } }
export class Setting {
  constructor(container) {
    this.settingEl = container.createDiv('setting-item');
    const info = this.settingEl.createDiv('setting-item-info');
    this.nameEl = info.createDiv('setting-item-name');
    this.descEl = info.createDiv('setting-item-description');
    this.controlEl = this.settingEl.createDiv('setting-item-control');
  }
  setName(name) { this.nameEl.textContent = name; return this; }
  setDesc(desc) { this.descEl.textContent = desc; return this; }
  setHeading() { this.settingEl.classList.add('setting-item-heading'); return this; }
  addText(cb) {
    const inputEl = this.controlEl.createEl('input');
    inputEl.type = 'text';
    cb({inputEl, setPlaceholder(value) { inputEl.placeholder = value; return this; }, setValue(value) { inputEl.value = value; return this; }});
    return this;
  }
  addToggle(cb) {
    const input = this.controlEl.createEl('input');
    input.type = 'checkbox';
    cb({setValue(value) { input.checked = value; return this; }, onChange(fn) { input.addEventListener('change', () => fn(input.checked)); return this; }});
    return this;
  }
  addDropdown(cb) {
    const select = this.controlEl.createEl('select');
    cb({addOption(value,label) { const option = select.createEl('option'); option.value = value; option.textContent = label; return this; },
      setValue(value) { select.value = value; return this; }, onChange(fn) { select.addEventListener('change', () => fn(select.value)); return this; }});
    return this;
  }
  addSlider(cb) {
    const sliderEl = this.controlEl.createEl('input'); sliderEl.type = 'range';
    this.controlEl.createSpan('slider-value').textContent = 'host %';
    cb({sliderEl, setLimits(min,max,step) { sliderEl.min = String(min); sliderEl.max = String(max); sliderEl.step = String(step); return this; },
      setValue(value) { sliderEl.value = String(value); return this; }, getValue() { return Number(sliderEl.value); },
      onChange(fn) { sliderEl.addEventListener('change', () => fn(Number(sliderEl.value))); return this; }});
    return this;
  }
  addColorPicker(cb) {
    const input = this.controlEl.createEl('input'); input.type = 'color';
    cb({setValue(value) { input.value = value; return this; }, onChange(fn) { input.addEventListener('change', () => fn(input.value)); return this; }});
    return this;
  }
  addExtraButton(cb) {
    const extraSettingsEl = this.controlEl.createEl('button');
    cb({extraSettingsEl, setIcon(name) { extraSettingsEl.textContent = name; return this; }, setTooltip(label) { extraSettingsEl.title = label; return this; }, onClick(fn) { extraSettingsEl.addEventListener('click', fn); return this; }});
    return this;
  }
  addButton(cb) {
    const buttonEl = this.controlEl.createEl('button');
    cb({buttonEl, setButtonText(value) { buttonEl.textContent = value; return this; }, onClick(fn) { buttonEl.addEventListener('click', fn); return this; }});
    return this;
  }
}
class NativeGroup {
  constructor(container) { this.root = container.createDiv('setting-group'); this.listEl = this.root.createDiv('setting-items'); }
  setHeading(heading) { this.root.createDiv('setting-group-heading').textContent = heading; return this; }
  addSetting(cb) { cb(new Setting(this.listEl)); return this; }
}
export let SettingGroup = NativeGroup;
export function setVersion(value) {
  version = value;
  SettingGroup = requireApiVersion('1.11.0') ? NativeGroup : undefined;
}
