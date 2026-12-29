#!/usr/bin/env python3
"""
AI Chat Vault - Native Messaging Host
Reads and writes favorites directly to any user-specified local folder (e.g. D:\AI收藏)
without browser session permission prompts or C-drive IndexedDB bloat.

Protocol: Chrome/Edge Native Messaging (4-byte little-endian length prefix + UTF-8 JSON).
Supports automatic chunked responses to stay safely under Chrome's 1MB single-message limit.
"""

import json
import os
import re
import struct
import subprocess
import sys

# Ensure binary stdio on Windows so \n is never translated to \r\n
if sys.platform == 'win32':
    import msvcrt
    msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)
    msvcrt.setmode(sys.stdout.fileno(), os.O_BINARY)

HOST_VERSION = '1.0.0'
DATA_DIR_NAME = '.vault-data'
ITEMS_DIR_NAME = 'items'
HTML_DIR_NAME = 'html'
INDEX_FILE_NAME = 'index.json'
TREE_FILE_NAME = 'tree.json'
CHUNK_SIZE = 480 * 1024  # 480KB UTF-8 chars per chunk (well under 1MB native messaging limit)


def read_message():
    raw_len = sys.stdin.buffer.read(4)
    if not raw_len or len(raw_len) < 4:
        return None
    msg_len = struct.unpack('<I', raw_len)[0]
    if msg_len == 0:
        return {}
    payload = sys.stdin.buffer.read(msg_len)
    if not payload:
        return None
    return json.loads(payload.decode('utf-8'))


def send_message(obj):
    encoded = json.dumps(obj, ensure_ascii=False).encode('utf-8')
    sys.stdout.buffer.write(struct.pack('<I', len(encoded)))
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()


def sanitize_filename(name):
    cleaned = re.sub(r'[\\/:*?"<>|\r\n]+', ' ', str(name or 'AI对话收藏'))
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()[:56]
    return cleaned or 'AI对话收藏'


def build_html_filename(record):
    rid = re.sub(r'[^a-zA-Z0-9]', '', str(record.get('id', '')))[:8] or 'item'
    base = sanitize_filename(record.get('title') or 'AI对话收藏')
    return f'{base}_{rid}.html'


def ensure_dirs(base_dir):
    base_dir = os.path.abspath(base_dir)
    data_dir = os.path.join(base_dir, DATA_DIR_NAME)
    items_dir = os.path.join(data_dir, ITEMS_DIR_NAME)
    html_dir = os.path.join(base_dir, HTML_DIR_NAME)
    os.makedirs(items_dir, exist_ok=True)
    os.makedirs(html_dir, exist_ok=True)
    return base_dir, data_dir, items_dir, html_dir


def extract_meta(record):
    """Lightweight metadata for fast list display (omits heavy messages/HTML/Base64 images)."""
    return {
        'id': record.get('id', ''),
        'sourceKey': record.get('sourceKey', ''),
        'docType': record.get('docType', 'ai_capture'),
        'platform': record.get('platform', 'chatgpt'),
        'mode': record.get('mode', 'qa'),
        'title': record.get('title', '未命名收藏'),
        'conversationTitle': record.get('conversationTitle', ''),
        'sourceUrl': record.get('sourceUrl', ''),
        'sourceTheme': record.get('sourceTheme', 'light'),
        'summary': record.get('summary', ''),
        'features': record.get('features') or {},
        'tags': record.get('tags') or [],
        'folder': record.get('folder') or '默认收藏',
        'folderId': record.get('folderId') or '',
        'note': record.get('note') or '',
        'starred': bool(record.get('starred', False)),
        'hasEdited': bool(record.get('editedHtml')),
        'wordCount': int(record.get('wordCount') or 0),
        'htmlFilename': record.get('htmlFilename') or '',
        'createdAt': record.get('createdAt', 0),
        'updatedAt': record.get('updatedAt', 0),
        '_metaOnly': True
    }


def read_index(data_dir):
    idx_path = os.path.join(data_dir, INDEX_FILE_NAME)
    if os.path.isfile(idx_path):
        try:
            with open(idx_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get('entries'), dict):
                return data
        except Exception:
            pass
    return {'version': 2, 'entries': {}}


def write_index(data_dir, idx):
    idx_path = os.path.join(data_dir, INDEX_FILE_NAME)
    tmp_path = idx_path + '.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        json.dump(idx, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, idx_path)


def rebuild_index_from_items(data_dir, items_dir):
    idx = {'version': 3, 'entries': {}}
    if os.path.isdir(items_dir):
        for fname in os.listdir(items_dir):
            if not fname.endswith('.json'):
                continue
            fpath = os.path.join(items_dir, fname)
            try:
                with open(fpath, 'r', encoding='utf-8') as f:
                    rec = json.load(f)
                if isinstance(rec, dict) and rec.get('id'):
                    idx['entries'][rec['id']] = extract_meta(rec)
            except Exception:
                continue
    write_index(data_dir, idx)
    return idx


def load_all_metas(base_dir):
    data_dir = os.path.join(os.path.abspath(base_dir), DATA_DIR_NAME)
    items_dir = os.path.join(data_dir, ITEMS_DIR_NAME)
    if not os.path.isdir(items_dir):
        return []
    idx = read_index(data_dir)
    # Rebuild if index missing, outdated format (v1), or item count mismatch
    item_files = [fn for fn in os.listdir(items_dir) if fn.endswith('.json')]
    entries = idx.get('entries', {})
    needs_rebuild = (
        idx.get('version', 1) < 3
        or len(entries) != len(item_files)
    )
    if needs_rebuild:
        idx = rebuild_index_from_items(data_dir, items_dir)
        entries = idx.get('entries', {})
    return list(entries.values())


def handle_ping(_msg):
    return {
        'ok': True,
        'version': HOST_VERSION,
        'python': sys.version.split()[0],
        'platform': sys.platform
    }


def handle_validate_dir(msg):
    path = (msg.get('baseDir') or '').strip()
    if not path:
        return {'ok': False, 'error': '路径不能为空'}
    abs_path = os.path.abspath(path)
    try:
        os.makedirs(abs_path, exist_ok=True)
        # Verify write permission with a tiny probe file
        probe = os.path.join(abs_path, '.ai_vault_write_test')
        with open(probe, 'w', encoding='utf-8') as f:
            f.write('ok')
        os.remove(probe)
        metas = load_all_metas(abs_path)
        return {'ok': True, 'baseDir': abs_path, 'existingCount': len(metas)}
    except Exception as e:
        return {'ok': False, 'error': f'无法写入目录：{e}'}


def handle_pick_folder(msg):
    initial = (msg.get('initialDir') or '').strip()
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes('-topmost', True)
        selected = filedialog.askdirectory(
            title='选择 AI 对话收藏馆默认存储文件夹（推荐 D 盘 / E 盘）',
            initialdir=initial if initial and os.path.isdir(initial) else None
        )
        root.destroy()
        if not selected:
            return {'ok': False, 'cancelled': True}
        return {'ok': True, 'baseDir': os.path.normpath(selected)}
    except Exception as e:
        return {'ok': False, 'error': f'无法打开文件夹选择器：{e}'}


def handle_open_folder(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    sub = (msg.get('subDir') or '').strip()
    if not base_dir:
        return {'ok': False, 'error': '未配置目录'}
    target = os.path.join(os.path.abspath(base_dir), sub) if sub else os.path.abspath(base_dir)
    if not os.path.exists(target):
        os.makedirs(target, exist_ok=True)
    try:
        if sys.platform == 'win32':
            os.startfile(target)
        elif sys.platform == 'darwin':
            subprocess.Popen(['open', target])
        else:
            subprocess.Popen(['xdg-open', target])
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def handle_save_item(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    record = msg.get('record')
    html_content = msg.get('htmlContent')
    save_html = msg.get('saveHtmlCopy', True)
    if not base_dir or not isinstance(record, dict):
        return {'ok': False, 'error': '缺少保存目录或数据'}

    abs_base, data_dir, items_dir, html_dir = ensure_dirs(base_dir)
    idx = read_index(data_dir)
    entries = idx.get('entries', {})

    # Check existing by id or sourceKey
    rid = record.get('id', '')
    source_key = record.get('sourceKey', '')
    existing_meta = None
    if rid and rid in entries:
        existing_meta = entries[rid]
    elif source_key:
        for em in entries.values():
            if em.get('sourceKey') == source_key:
                existing_meta = em
                break

    old_html_name = ''
    is_update = False
    if existing_meta:
        is_update = True
        rid = existing_meta['id']
        record['id'] = rid
        old_html_name = existing_meta.get('htmlFilename', '')
        # Preserve createdAt / starred / tags / note / folder if incoming payload omitted them
        if not record.get('createdAt') and existing_meta.get('createdAt'):
            record['createdAt'] = existing_meta['createdAt']

    html_filename = build_html_filename(record) if save_html else (old_html_name or '')
    record['htmlFilename'] = html_filename

    # 1. Write full JSON item
    item_path = os.path.join(items_dir, f'{rid}.json')
    tmp_path = item_path + '.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        json.dump(record, f, ensure_ascii=False)
    os.replace(tmp_path, item_path)

    # 2. Write standalone offline HTML file
    if save_html and isinstance(html_content, str) and html_content:
        if old_html_name and old_html_name != html_filename:
            old_path = os.path.join(html_dir, old_html_name)
            if os.path.isfile(old_path):
                try:
                    os.remove(old_path)
                except Exception:
                    pass
        html_path = os.path.join(html_dir, html_filename)
        with open(html_path, 'w', encoding='utf-8') as f:
            f.write(html_content)

    # 3. Update index.json
    meta = extract_meta(record)
    entries[rid] = meta
    idx['version'] = 3
    idx['entries'] = entries
    write_index(data_dir, idx)

    return {
        'ok': True,
        'isUpdate': is_update,
        'meta': meta,
        'baseDir': abs_base
    }


def handle_list_items(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    if not base_dir or not os.path.isdir(base_dir):
        return {'ok': True, 'items': []}

    filters = msg.get('filters') or {}
    metas = load_all_metas(base_dir)

    platform = filters.get('platform', 'all')
    folder = filters.get('folder', 'all')
    tag = filters.get('tag', '')
    starred_only = bool(filters.get('starredOnly', False))
    feature = filters.get('feature', 'all')
    query = (filters.get('query') or '').strip().lower()
    sort_by = filters.get('sortBy', 'updatedAt')
    limit = int(filters.get('limit') or 0)

    terms = [t for t in query.split() if t] if query else []
    items_dir = os.path.join(os.path.abspath(base_dir), DATA_DIR_NAME, ITEMS_DIR_NAME)

    filtered = []
    for m in metas:
        if platform != 'all' and m.get('platform') != platform:
            continue
        if folder != 'all' and (m.get('folder') or '默认收藏') != folder:
            continue
        if starred_only and not m.get('starred'):
            continue
        if tag and tag not in (m.get('tags') or []):
            continue
        if feature != 'all' and not (m.get('features') or {}).get(feature):
            continue

        if terms:
            # First check lightweight meta fields
            quick_hay = '\n'.join([
                m.get('title', ''),
                m.get('conversationTitle', ''),
                m.get('summary', ''),
                m.get('folder', ''),
                m.get('note', ''),
                ' '.join(m.get('tags') or [])
            ]).lower()
            if not all(t in quick_hay for t in terms):
                # Fall back to full item searchIndex (includes full answer text & LaTeX sources)
                fpath = os.path.join(items_dir, f"{m['id']}.json")
                matched_full = False
                if os.path.isfile(fpath):
                    try:
                        with open(fpath, 'r', encoding='utf-8') as f:
                            full_rec = json.load(f)
                        full_hay = (full_rec.get('searchIndex') or '').lower()
                        if all(t in full_hay for t in terms):
                            matched_full = True
                    except Exception:
                        pass
                if not matched_full:
                    continue

        filtered.append(m)

    if sort_by == 'createdAt':
        filtered.sort(key=lambda x: x.get('createdAt', 0), reverse=True)
    elif sort_by == 'title':
        filtered.sort(key=lambda x: (x.get('title') or '').lower())
    else:
        filtered.sort(key=lambda x: x.get('updatedAt') or x.get('createdAt') or 0, reverse=True)

    if limit > 0:
        filtered = filtered[:limit]

    return {'ok': True, 'items': filtered}


def handle_get_item_chunk(msg):
    """Return full item JSON in safe chunks (<500KB each) so huge Base64 images never hit Chrome's 1MB limit."""
    base_dir = (msg.get('baseDir') or '').strip()
    rid = (msg.get('id') or '').strip()
    chunk_idx = int(msg.get('chunkIndex') or 0)
    if not base_dir or not rid:
        return {'ok': False, 'error': '缺少参数'}

    item_path = os.path.join(os.path.abspath(base_dir), DATA_DIR_NAME, ITEMS_DIR_NAME, f'{rid}.json')
    if not os.path.isfile(item_path):
        return {'ok': False, 'error': '条目不存在'}

    with open(item_path, 'r', encoding='utf-8') as f:
        raw_text = f.read()

    total_len = len(raw_text)
    total_chunks = max(1, (total_len + CHUNK_SIZE - 1) // CHUNK_SIZE)
    start = chunk_idx * CHUNK_SIZE
    end = start + CHUNK_SIZE
    chunk = raw_text[start:end]
    return {
        'ok': True,
        'chunk': chunk,
        'chunkIndex': chunk_idx,
        'totalChunks': total_chunks
    }


def handle_delete_item(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    rid = (msg.get('id') or '').strip()
    if not base_dir or not rid:
        return {'ok': False, 'error': '缺少参数'}

    abs_base = os.path.abspath(base_dir)
    data_dir = os.path.join(abs_base, DATA_DIR_NAME)
    items_dir = os.path.join(data_dir, ITEMS_DIR_NAME)
    html_dir = os.path.join(abs_base, HTML_DIR_NAME)

    idx = read_index(data_dir)
    entries = idx.get('entries', {})
    html_name = ''
    if rid in entries:
        html_name = entries[rid].get('htmlFilename', '')
        del entries[rid]
        write_index(data_dir, idx)

    item_path = os.path.join(items_dir, f'{rid}.json')
    if os.path.isfile(item_path):
        if not html_name:
            try:
                with open(item_path, 'r', encoding='utf-8') as f:
                    html_name = json.load(f).get('htmlFilename', '')
            except Exception:
                pass
        try:
            os.remove(item_path)
        except Exception:
            pass

    if html_name:
        html_path = os.path.join(html_dir, html_name)
        if os.path.isfile(html_path):
            try:
                os.remove(html_path)
            except Exception:
                pass

    return {'ok': True}


def handle_get_saved_keys(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    prefix = msg.get('prefix') or ''
    if not base_dir or not os.path.isdir(base_dir):
        return {'ok': True, 'keys': {}}
    metas = load_all_metas(base_dir)
    keys = {}
    for m in metas:
        sk = m.get('sourceKey') or ''
        if sk and (not prefix or sk.startswith(prefix)):
            keys[sk] = m.get('id', '')
    return {'ok': True, 'keys': keys}


def handle_find_by_source_key(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    source_key = msg.get('sourceKey') or ''
    if not base_dir or not source_key or not os.path.isdir(base_dir):
        return {'ok': True, 'meta': None}
    for m in load_all_metas(base_dir):
        if m.get('sourceKey') == source_key:
            return {'ok': True, 'meta': m}
    return {'ok': True, 'meta': None}


def handle_read_tree(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    if not base_dir:
        return {'ok': True, 'tree': {'version': 1, 'folders': []}}
    tree_path = os.path.join(os.path.abspath(base_dir), DATA_DIR_NAME, TREE_FILE_NAME)
    if os.path.isfile(tree_path):
        try:
            with open(tree_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get('folders'), list):
                return {'ok': True, 'tree': data}
        except Exception:
            pass
    return {'ok': True, 'tree': {'version': 1, 'folders': []}}


def handle_save_tree(msg):
    base_dir = (msg.get('baseDir') or '').strip()
    tree = msg.get('tree')
    if not base_dir or not isinstance(tree, dict):
        return {'ok': False, 'error': '缺少目录或目录树数据'}
    _, data_dir, _, _ = ensure_dirs(base_dir)
    tree_path = os.path.join(data_dir, TREE_FILE_NAME)
    tmp_path = tree_path + '.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        json.dump(tree, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, tree_path)
    return {'ok': True}


HANDLERS = {
    'ping': handle_ping,
    'validate_dir': handle_validate_dir,
    'pick_folder': handle_pick_folder,
    'open_folder': handle_open_folder,
    'save_item': handle_save_item,
    'list_items': handle_list_items,
    'get_item_chunk': handle_get_item_chunk,
    'delete_item': handle_delete_item,
    'get_saved_keys': handle_get_saved_keys,
    'find_by_source_key': handle_find_by_source_key,
    'read_tree': handle_read_tree,
    'save_tree': handle_save_tree
}


def main():
    msg = read_message()
    if msg is None:
        return
    action = msg.get('action')
    handler = HANDLERS.get(action)
    if not handler:
        send_message({'ok': False, 'error': f'Unknown action: {action}'})
        return
    try:
        res = handler(msg)
        send_message(res)
    except Exception as e:
        send_message({'ok': False, 'error': str(e)})


if __name__ == '__main__':
    main()
