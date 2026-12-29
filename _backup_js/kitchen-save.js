/**
 * 云朵小灶 · 存档完整性模块（纯逻辑，无 UI、无网络）
 *
 * 解决的问题：
 *   旧版加密导出 / 本机备份只带 profile，漏掉独立存储的 `fk_panel_decor_v1`
 *   （家园家具的坐标、缩放、镜像）。导入恢复后家具摆放全部丢失。
 *
 * 新格式：
 *   - 加密导出：`FK2.<salt>.<iv>.<cipher>`，cipher 解密后是
 *     `{ format:'fk-save', version:2, profile, decor }`。
 *   - 本机备份：`{ format:'fk-backup', version:2, at, profile, decor }`。
 *   - 仍能读取旧导出（FK1 旧 AES、FK0 旧弱 XOR）与旧本机备份（{at, profile}），
 *     并按需给出 warnings；新导出绝不会再生成弱 XOR。
 *   - WebCrypto 不可用时直接拒绝导出 / 解密（抛 CRYPTO_UNAVAILABLE），不静默降级。
 *
 * 浏览器：<script src="kitchen-save.js"></script> 后使用 window.KitchenSave。
 * Node：const save = require('./kitchen-save.js')。
 * 只读/变换纯函数，不读写 localStorage、不直接改传入对象。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.KitchenSave = factory(root);
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
  'use strict';

  var PAYLOAD_FORMAT = 'fk-save';
  var BACKUP_FORMAT = 'fk-backup';
  var PAYLOAD_VERSION = 2;
  var BACKUP_VERSION = 2;
  var PBKDF2_ITERATIONS = 60000;
  var SALT_BYTES = 16;
  var IV_BYTES = 12;
  var ENC_PREFIX = 'FK2';
  var LEGACY_AES_PREFIX = 'FK1';
  var LEGACY_XOR_PREFIX = 'FK0';

  var ERROR_CODES = {
    INVALID_PAYLOAD: 'INVALID_PAYLOAD',
    PASSWORD_REQUIRED: 'PASSWORD_REQUIRED',
    CRYPTO_UNAVAILABLE: 'CRYPTO_UNAVAILABLE',
    ENCRYPT_FAILED: 'ENCRYPT_FAILED',
    DECRYPT_FAILED: 'DECRYPT_FAILED',
    BACKUP_CORRUPT: 'BACKUP_CORRUPT',
    RESTORE_INVALID: 'RESTORE_INVALID'
  };

  function KitchenSaveError(code, message, cause) {
    var err = Error.call(this, message || '存档错误');
    this.name = 'KitchenSaveError';
    this.code = code || 'SAVE_ERROR';
    this.message = err.message || message || '存档错误';
    if (cause !== undefined) this.cause = cause;
    if (Error.captureStackTrace) Error.captureStackTrace(this, KitchenSaveError);
  }
  KitchenSaveError.prototype = Object.create(Error.prototype);
  KitchenSaveError.prototype.constructor = KitchenSaveError;

  function fail(code, message, cause) {
    return new KitchenSaveError(code, message, cause);
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isValidDecor(value) {
    return isPlainObject(value) || Array.isArray(value);
  }

  function cloneJson(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (err) {
      throw fail(ERROR_CODES.INVALID_PAYLOAD, '数据无法序列化为 JSON', err);
    }
  }

  function assertProfile(profile) {
    if (!isPlainObject(profile)) {
      throw fail(ERROR_CODES.INVALID_PAYLOAD, 'profile 必须是一个对象');
    }
  }

  /** 把 profile 与 decor 完整封装成新格式 payload；不共享引用。 */
  function buildPayload(profile, decor) {
    assertProfile(profile);
    if (decor !== undefined && decor !== null && !isValidDecor(decor)) {
      throw fail(ERROR_CODES.INVALID_PAYLOAD, 'decor 必须是一个对象或数组');
    }
    return {
      format: PAYLOAD_FORMAT,
      version: PAYLOAD_VERSION,
      profile: cloneJson(profile),
      decor: cloneJson(decor === undefined || decor === null ? {} : decor)
    };
  }

  /**
   * 拆出 profile / decor。
   * - 新格式：must have format:'fk-save' + version:2 + profile 对象。
   * - 旧格式：直接就是旧 profile 对象 → decor 为空、legacy:true。
   * 返回 { profile, decor, legacy } 均为深拷贝。
   */
  function splitPayload(payload) {
    if (!isPlainObject(payload)) {
      throw fail(ERROR_CODES.INVALID_PAYLOAD, '存档内容不是对象');
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'format')) {
      if (payload.format !== PAYLOAD_FORMAT) {
        throw fail(ERROR_CODES.INVALID_PAYLOAD, '未知的存档格式：' + String(payload.format));
      }
      if (payload.version !== PAYLOAD_VERSION) {
        throw fail(ERROR_CODES.INVALID_PAYLOAD, '不支持的存档版本：' + String(payload.version));
      }
      if (!isPlainObject(payload.profile)) {
        throw fail(ERROR_CODES.INVALID_PAYLOAD, '新存档缺少有效的 profile');
      }
      if (payload.decor !== undefined && !isValidDecor(payload.decor)) {
        throw fail(ERROR_CODES.INVALID_PAYLOAD, '新存档的 decor 无效');
      }
      return {
        profile: cloneJson(payload.profile),
        decor: cloneJson(payload.decor === undefined ? {} : payload.decor),
        legacy: false
      };
    }
    // 旧版直接序列化 profile 的存档，没有任何信封字段。
    assertProfile(payload);
    var profile;
    try {
      profile = cloneJson(payload);
    } catch (err) {
      throw fail(ERROR_CODES.INVALID_PAYLOAD, '旧存档不是有效的 JSON 数据', err);
    }
    return { profile: profile, decor: {}, legacy: true };
  }

  function getWebCrypto() {
    try {
      if (root && root.crypto && root.crypto.subtle) return root.crypto;
    } catch (err) { /* ignore */ }
    try {
      if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
        return globalThis.crypto;
      }
    } catch (err2) { /* ignore */ }
    try {
      if (typeof require === 'function') {
        var nodeCrypto = require('crypto');
        if (nodeCrypto && nodeCrypto.webcrypto && nodeCrypto.webcrypto.subtle) {
          return nodeCrypto.webcrypto;
        }
      }
    } catch (err3) { /* ignore */ }
    return null;
  }

  function isCryptoAvailable() {
    return !!getWebCrypto();
  }

  function bytesToB64(bytes) {
    if (typeof btoa === 'function') {
      var s = '';
      for (var i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
      return btoa(s);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('base64');
    }
    throw fail(ERROR_CODES.ENCRYPT_FAILED, '当前环境缺少 base64 编码能力');
  }

  function b64ToBytes(str) {
    if (typeof atob === 'function') {
      var s = atob(str);
      var out = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(str, 'base64'));
    }
    throw fail(ERROR_CODES.DECRYPT_FAILED, '当前环境缺少 base64 解码能力');
  }

  function randomBytes(cryptoObj, len) {
    var out = new Uint8Array(len);
    cryptoObj.getRandomValues(out);
    return out;
  }

  async function deriveKey(cryptoObj, pass, salt, iterations) {
    var enc = new TextEncoder();
    var base = await cryptoObj.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return cryptoObj.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: iterations || PBKDF2_ITERATIONS, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /** 旧版 FK0 的弱 XOR，仅用于读旧存档；新导出绝不调用。 */
  function xorCrypt(bytes, pass) {
    var enc = new TextEncoder();
    var key = enc.encode(pass || 'forest');
    var out = new Uint8Array(bytes.length);
    for (var i = 0; i < bytes.length; i += 1) out[i] = bytes[i] ^ key[i % key.length];
    return out;
  }

  function parsePlainJsonBytes(bytes) {
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (err) {
      throw fail(ERROR_CODES.DECRYPT_FAILED, '密码不对或存档已损坏', err);
    }
  }

  /**
   * 加密整套存档（profile + decor）。签名：encryptSave(profile, decor, pass) -> Promise<string>
   * 生成 FK2.<salt>.<iv>.<cipher>；不会生成 FK0/FK1。
   */
  async function encryptSave(profile, decor, pass) {
    if (typeof pass !== 'string' || !pass.length) {
      throw fail(ERROR_CODES.PASSWORD_REQUIRED, '请先填一个存档密码');
    }
    var payload = buildPayload(profile, decor);
    var cryptoObj = getWebCrypto();
    if (!cryptoObj) {
      throw fail(ERROR_CODES.CRYPTO_UNAVAILABLE, '当前环境不支持 WebCrypto 安全加密，已拒绝导出（不会降级为弱 XOR）');
    }
    var bytes;
    try {
      bytes = new TextEncoder().encode(JSON.stringify(payload));
    } catch (err) {
      throw fail(ERROR_CODES.ENCRYPT_FAILED, '存档数据无法编码', err);
    }
    var salt = randomBytes(cryptoObj, SALT_BYTES);
    var iv = randomBytes(cryptoObj, IV_BYTES);
    var cipher;
    try {
      var key = await deriveKey(cryptoObj, pass, salt);
      cipher = await cryptoObj.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, bytes);
    } catch (err2) {
      throw fail(ERROR_CODES.ENCRYPT_FAILED, '加密失败：' + (err2 && err2.message ? err2.message : '未知错误'), err2);
    }
    return ENC_PREFIX + '.' + bytesToB64(salt) + '.' + bytesToB64(iv) + '.' + bytesToB64(new Uint8Array(cipher));
  }

  /**
   * 解密整套存档。签名：decryptSave(text, pass) -> Promise<{profile, decor, legacy, warnings}>
   * - FK2：新格式，带 decor。
   * - FK1：旧版 AES，只含 profile；legacy:true，decor:{}。
   * - FK0：旧版弱 XOR，只含 profile；legacy:true，decor:{}，并带 INSECURE_LEGACY_XOR 警告。
   * 任一步失败均抛错，不返回半成品。
   */
  async function decryptSave(text, pass) {
    if (typeof pass !== 'string' || !pass.length) {
      throw fail(ERROR_CODES.PASSWORD_REQUIRED, '请先填导出时使用的密码');
    }
    var rawText = String(text === undefined || text === null ? '' : text).trim();
    if (!rawText) throw fail(ERROR_CODES.DECRYPT_FAILED, '存档内容为空或格式不对');
    // A 51.0 backup is a JSON envelope encrypted with PBKDF2-SHA-256
    // (600000 iterations) and AES-GCM.  Its business shape is migrated by
    // KitchenMeta.normalizeProfile; this layer supplies the matching decrypted
    // payload and converts the stored room transforms to the local decor map.
    var reference = null;
    if (rawText.charAt(0) === '{') {
      try { reference = JSON.parse(rawText); } catch (ignore) {}
    }
    if (reference && reference.format === 'forest-kitchen-19') {
      var gcrypto = getWebCrypto();
      if (!gcrypto) throw fail(ERROR_CODES.CRYPTO_UNAVAILABLE, '当前环境不支持 WebCrypto 安全解密，无法解码 51.0 存档');
      if (typeof reference.salt !== 'string' || typeof reference.iv !== 'string' || typeof reference.data !== 'string') {
        throw fail(ERROR_CODES.DECRYPT_FAILED, '密码不对或存档已损坏');
      }
      try {
        var rsalt = b64ToBytes(reference.salt);
        var riv = b64ToBytes(reference.iv);
        var rcipher = b64ToBytes(reference.data);
        if (rsalt.length !== 16 || riv.length !== 12 || rcipher.length > 6000000) throw new Error('bad envelope');
        var rkey = await deriveKey(gcrypto, pass, rsalt, 600000);
        var rplain = await gcrypto.subtle.decrypt({ name: 'AES-GCM', iv: riv }, rkey, rcipher);
        var rprofile = JSON.parse(new TextDecoder().decode(rplain));
        if (!rprofile || typeof rprofile !== 'object' || Array.isArray(rprofile)) throw new Error('bad payload');
        var rdecor = {};
        if (rprofile.home && rprofile.home.decor && Array.isArray(rprofile.home.decor.layouts)) {
          var rsaved = {};
          rprofile.home.decor.layouts.forEach(function (layout, home) {
            if (!Array.isArray(layout)) return;
            var room = {};
            var savedRoom = {};
            layout.forEach(function (item, index) {
              if (!item || typeof item !== 'object' || !Number.isFinite(Number(item.id))) return;
              var st = {
                x: Number.isFinite(Number(item.x)) ? Number(item.x) : 50,
                y: Number.isFinite(Number(item.y)) ? Number(item.y) : 50,
                s: Number.isFinite(Number(item.scale)) ? Number(item.scale) : 100,
                f: !!item.flip,
              };
              if (Number.isInteger(item.layer31)) st.l = item.layer31;
              room[index] = st;
              savedRoom[index] = Object.assign({}, st);
            });
            if (Object.keys(room).length) {
              rdecor[home] = room;
              rsaved[home] = savedRoom;
            }
          });
          if (Object.keys(rsaved).length) rdecor.saved = rsaved;
        }
        return {
          profile: rprofile,
          decor: rdecor,
          legacy: true,
          warnings: [{
            code: 'REFERENCE_51_SAVE',
            message: '已从 51.0 存档迁移；原站未结算的进行中普通关不回放，已结算进度、家具布置与未完成精灵局保留',
          }],
        };
      } catch (rerr) {
        throw fail(ERROR_CODES.DECRYPT_FAILED, '密码不对或存档已损坏', rerr);
      }
    }
    var parts = rawText.split('.');
    var prefix = parts[0];

    if (prefix === LEGACY_XOR_PREFIX) {
      if (parts.length !== 2) throw fail(ERROR_CODES.DECRYPT_FAILED, '密码不对或存档已损坏');
      try {
        var xorBytes = xorCrypt(b64ToBytes(parts[1]), pass);
        var xorData = parsePlainJsonBytes(xorBytes);
        var xorSplit = splitPayload(xorData);
        return {
          profile: xorSplit.profile,
          decor: xorSplit.decor,
          legacy: true,
          warnings: [{
            code: 'INSECURE_LEGACY_XOR',
            message: '该旧存档使用已淘汰的弱 XOR 加密，建议导入后立即用密码重新导出。'
          }]
        };
      } catch (err) {
        if (err && err.code === ERROR_CODES.DECRYPT_FAILED) throw err;
        throw fail(ERROR_CODES.DECRYPT_FAILED, '密码不对或存档已损坏', err);
      }
    }

    if (prefix !== ENC_PREFIX && prefix !== LEGACY_AES_PREFIX) {
      throw fail(ERROR_CODES.DECRYPT_FAILED, '存档格式不对');
    }
    if (parts.length !== 4) throw fail(ERROR_CODES.DECRYPT_FAILED, '存档格式不对');
    var cryptoObj = getWebCrypto();
    if (!cryptoObj) {
      throw fail(ERROR_CODES.CRYPTO_UNAVAILABLE, '当前环境不支持 WebCrypto 安全解密，无法解码加密存档');
    }
    var parsed;
    try {
      var salt = b64ToBytes(parts[1]);
      var iv = b64ToBytes(parts[2]);
      var cipher = b64ToBytes(parts[3]);
      var key = await deriveKey(cryptoObj, pass, salt);
      var plain = await cryptoObj.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, cipher);
      parsed = JSON.parse(new TextDecoder().decode(plain));
    } catch (err2) {
      throw fail(ERROR_CODES.DECRYPT_FAILED, '密码不对或存档已损坏', err2);
    }
    var split;
    try {
      split = splitPayload(parsed);
    } catch (err3) {
      throw fail(ERROR_CODES.DECRYPT_FAILED, '密码不对或存档已损坏', err3);
    }
    if (prefix === LEGACY_AES_PREFIX) {
      // 旧版 FK1 只有 profile，没有 decor。
      return { profile: split.profile, decor: {}, legacy: true, warnings: [] };
    }
    return { profile: split.profile, decor: split.decor, legacy: false, warnings: [] };
  }

  /** 生成新版本机备份对象（含 decor）。 */
  function createBackup(profile, decor, options) {
    var payload = buildPayload(profile, decor);
    var at = options && Number.isFinite(options.at) ? options.at : Date.now();
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      at: at,
      profile: payload.profile,
      decor: payload.decor
    };
  }

  function serializeBackup(profile, decor, options) {
    return JSON.stringify(createBackup(profile, decor, options));
  }

  /**
   * 校验并解析本机备份（字符串或对象）。
   * 支持新版 {format:'fk-backup',version:2,at,profile,decor} 与旧版 {at,profile}。
   * 失败抛 BACKUP_CORRUPT；成功返回深拷贝 + legacy/warnings。
   */
  function parseBackup(input) {
    var obj = input;
    if (typeof input === 'string') {
      try {
        obj = JSON.parse(input);
      } catch (err) {
        throw fail(ERROR_CODES.BACKUP_CORRUPT, '本机备份损坏或格式不对', err);
      }
    }
    if (!isPlainObject(obj)) throw fail(ERROR_CODES.BACKUP_CORRUPT, '本机备份损坏或格式不对');

    if (obj.format === BACKUP_FORMAT) {
      if (obj.version !== BACKUP_VERSION) throw fail(ERROR_CODES.BACKUP_CORRUPT, '不支持的本机备份版本');
      if (!isPlainObject(obj.profile)) throw fail(ERROR_CODES.BACKUP_CORRUPT, '本机备份缺少有效的 profile');
      if (!isValidDecor(obj.decor)) throw fail(ERROR_CODES.BACKUP_CORRUPT, '本机备份缺少有效的 decor');
      return {
        profile: cloneJson(obj.profile),
        decor: cloneJson(obj.decor),
        at: Number.isFinite(obj.at) ? obj.at : null,
        legacy: false,
        warnings: []
      };
    }

    // 旧版本机备份：{ at, profile }，没有 decor。
    if (Object.prototype.hasOwnProperty.call(obj, 'profile')) {
      if (!isPlainObject(obj.profile)) throw fail(ERROR_CODES.BACKUP_CORRUPT, '本机备份缺少有效的 profile');
      var hasDecor = isValidDecor(obj.decor);
      return {
        profile: cloneJson(obj.profile),
        decor: hasDecor ? cloneJson(obj.decor) : {},
        at: Number.isFinite(obj.at) ? obj.at : null,
        legacy: true,
        warnings: hasDecor ? [] : [{
          code: 'LEGACY_BACKUP_WITHOUT_DECOR',
          message: '旧版本机备份不含家园布置，恢复后布置为空。'
        }]
      };
    }
    throw fail(ERROR_CODES.BACKUP_CORRUPT, '本机备份损坏或格式不对');
  }

  function snapshotCurrent(current) {
    try {
      if (!isPlainObject(current) || !isPlainObject(current.profile)) return null;
      var decor = current.decor === undefined || current.decor === null ? {} : current.decor;
      if (!isValidDecor(decor)) return null;
      return { profile: cloneJson(current.profile), decor: cloneJson(decor) };
    } catch (err) {
      return null;
    }
  }

  /**
   * 恢复前的纯函数校验/转换：不直接改当前状态。
   * 返回 { ok:true, profile, decor, state:{profile,decor}, legacy, warnings, error:null }
   * 失败返回 { ok:false, error:{code,message}, profile, decor, state, warnings:[], legacy:false }。
   * 失败时 profile/decor 是 current 的深拷贝（无 current 则为 null）；调用方只在 ok 时替换。
   */
  function applyRestore(current, incoming) {
    try {
      if (!isPlainObject(incoming) || !isPlainObject(incoming.profile)) {
        throw fail(ERROR_CODES.RESTORE_INVALID, '恢复数据缺少有效的 profile');
      }
      var incomingDecor = incoming.decor === undefined || incoming.decor === null ? {} : incoming.decor;
      if (!isValidDecor(incomingDecor)) {
        throw fail(ERROR_CODES.RESTORE_INVALID, '恢复数据中的家园布置无效');
      }
      var profile = cloneJson(incoming.profile);
      var decor = cloneJson(incomingDecor);
      var warnings = Array.isArray(incoming.warnings) ? incoming.warnings.map(function (w) {
        return typeof w === 'string' ? w : cloneJson(w);
      }) : [];
      return {
        ok: true,
        profile: profile,
        decor: decor,
        state: { profile: profile, decor: decor },
        legacy: !!incoming.legacy,
        warnings: warnings,
        error: null
      };
    } catch (err) {
      var cur = snapshotCurrent(current);
      return {
        ok: false,
        error: {
          code: err && err.code ? err.code : ERROR_CODES.RESTORE_INVALID,
          message: err && err.message ? err.message : '恢复数据无效'
        },
        profile: cur ? cur.profile : null,
        decor: cur ? cur.decor : null,
        state: cur,
        legacy: false,
        warnings: []
      };
    }
  }

  var api = {
    moduleVersion: 1,
    PAYLOAD_FORMAT: PAYLOAD_FORMAT,
    BACKUP_FORMAT: BACKUP_FORMAT,
    PAYLOAD_VERSION: PAYLOAD_VERSION,
    BACKUP_VERSION: BACKUP_VERSION,
    PBKDF2_ITERATIONS: PBKDF2_ITERATIONS,
    ENCRYPTION_PREFIX: ENC_PREFIX,
    ERROR_CODES: Object.freeze(ERROR_CODES),
    KitchenSaveError: KitchenSaveError,
    isCryptoAvailable: isCryptoAvailable,
    buildPayload: buildPayload,
    splitPayload: splitPayload,
    encryptSave: encryptSave,
    decryptSave: decryptSave,
    createBackup: createBackup,
    serializeBackup: serializeBackup,
    parseBackup: parseBackup,
    applyRestore: applyRestore
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  return api;
});
