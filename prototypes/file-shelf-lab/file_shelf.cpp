#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <windowsx.h>
#include <shlwapi.h>
#include <cstring>
#include <ole2.h>
#include <shellapi.h>
#include <shlobj.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <string>
#include <vector>

constexpr size_t MAX_ITEMS = 4096;
constexpr UINT REFRESH_LIST = WM_APP + 1;
constexpr int LIST_ID = 101, REMOVE_ID = 102, CLEAR_ID = 103, REFRESH_ID = 104, DRAG_ID = 105;
const COLORREF BG = RGB(23, 25, 30), PANEL = RGB(36, 39, 46), FG = RGB(235, 236, 240);
HBRUSH backgroundBrush = nullptr, panelBrush = nullptr;
HFONT uiFont = nullptr;
HWND listBox = nullptr, statusLine = nullptr, removeButton = nullptr, clearButton = nullptr,
     refreshButton = nullptr, dragButton = nullptr, heading = nullptr, hint = nullptr;
std::wstring status = L"Drop files or folders from Explorer. Drag selected items out.";

struct Reference {
    std::wstring path;
    DWORD attributes = INVALID_FILE_ATTRIBUTES;
};

bool samePath(const std::wstring& a, const std::wstring& b) {
    return CompareStringOrdinal(a.c_str(), static_cast<int>(a.size()), b.c_str(),
                                static_cast<int>(b.size()), TRUE) == CSTR_EQUAL;
}

std::wstring normalizePath(const std::wstring& path) {
    if (path.empty() || PathIsRelativeW(path.c_str())) return {};
    DWORD n = GetFullPathNameW(path.c_str(), 0, nullptr, nullptr);
    if (!n || n > 32768) return {};
    std::wstring result(n, L'\0');
    DWORD written = GetFullPathNameW(path.c_str(), n, result.data(), nullptr);
    if (!written || written >= n) return {};
    result.resize(written);
    return result;
}

struct Shelf {
    std::vector<Reference> entries;
    size_t add(const std::vector<std::wstring>& paths) {
        size_t added = 0;
        for (const auto& path : paths) {
            auto normalized = normalizePath(path);
            if (normalized.empty() || entries.size() >= MAX_ITEMS) continue;
            if (std::any_of(entries.begin(), entries.end(), [&](const auto& item) {
                return samePath(item.path, normalized);
            })) continue;
            entries.push_back({std::move(normalized), INVALID_FILE_ATTRIBUTES});
            ++added;
        }
        return added;
    }
    void refresh() {
        for (auto& item : entries) {
            // Network/offline entries are left unresolved to avoid blocking the UI.
            item.attributes = item.path.starts_with(L"\\\\") ? INVALID_FILE_ATTRIBUTES : GetFileAttributesW(item.path.c_str());
        }
    }
};
Shelf shelf;

FORMATETC hdropFormat() {
    return {CF_HDROP, nullptr, DVASPECT_CONTENT, -1, TYMED_HGLOBAL};
}

std::vector<std::wstring> readFilePaths(IDataObject* data) {
    std::vector<std::wstring> paths;
    if (!data) return paths;
    auto format = hdropFormat();
    STGMEDIUM medium{};
    if (FAILED(data->GetData(&format, &medium))) return paths;
    struct Guard {
        STGMEDIUM* medium;
        ~Guard() { ReleaseStgMedium(medium); }
    } guard{&medium};
    if (medium.tymed != TYMED_HGLOBAL || !medium.hGlobal) return paths;
    auto drop = reinterpret_cast<HDROP>(medium.hGlobal);
    UINT count = DragQueryFileW(drop, 0xFFFFFFFF, nullptr, 0);
    if (count > MAX_ITEMS) return {};
    paths.reserve(count);
    for (UINT i = 0; i < count; ++i) {
        UINT length = DragQueryFileW(drop, i, nullptr, 0);
        if (!length || length > 32767) continue;
        std::wstring path(length + 1, L'\0');
        if (DragQueryFileW(drop, i, path.data(), length + 1) == length) {
            path.resize(length);
            paths.push_back(std::move(path));
        }
    }
    return paths;
}

HRESULT setGlobalFormat(IDataObject* data, CLIPFORMAT format, const void* bytes, size_t length) {
    HGLOBAL storage = GlobalAlloc(GMEM_MOVEABLE, length);
    if (!storage) return E_OUTOFMEMORY;
    void* ptr = GlobalLock(storage);
    if (!ptr) { GlobalFree(storage); return E_OUTOFMEMORY; }
    memcpy(ptr, bytes, length);
    GlobalUnlock(storage);
    FORMATETC description{format, nullptr, DVASPECT_CONTENT, -1, TYMED_HGLOBAL};
    STGMEDIUM medium{};
    medium.tymed = TYMED_HGLOBAL;
    medium.hGlobal = storage;
    HRESULT result = data->SetData(&description, &medium, TRUE);
    if (FAILED(result)) GlobalFree(storage);
    return result;
}

HRESULT createFileObject(const std::vector<std::wstring>& paths, IDataObject** object) {
    if (!object || paths.empty() || paths.size() > MAX_ITEMS) return E_INVALIDARG;
    *object = nullptr;
    size_t units = 1;
    for (const auto& path : paths) {
        if (path.empty() || path.size() > 32767 || path.find(L'\0') != std::wstring::npos) return E_INVALIDARG;
        units += path.size() + 1;
    }
    std::vector<BYTE> bytes(sizeof(DROPFILES) + units * sizeof(wchar_t), 0);
    DROPFILES info{};
    info.pFiles = sizeof(DROPFILES);
    info.fWide = TRUE;
    memcpy(bytes.data(), &info, sizeof(info));
    size_t offset = sizeof(info);
    for (const auto& path : paths) {
        size_t length = (path.size() + 1) * sizeof(wchar_t);
        memcpy(bytes.data() + offset, path.c_str(), length);
        offset += length;
    }

    // Request a shell-provided generic IDataObject, then add only the path list
    // and copy preference. No payload or source file content is accessed.
    IDataObject* data = nullptr;
    HRESULT hr = SHCreateDataObject(nullptr, 0, nullptr, nullptr, IID_PPV_ARGS(&data));
    if (FAILED(hr)) return hr;
    hr = setGlobalFormat(data, CF_HDROP, bytes.data(), bytes.size());
    if (SUCCEEDED(hr)) {
        CLIPFORMAT preferred = static_cast<CLIPFORMAT>(RegisterClipboardFormatW(CFSTR_PREFERREDDROPEFFECT));
        DWORD copy = DROPEFFECT_COPY;
        if (preferred) hr = setGlobalFormat(data, preferred, &copy, sizeof(copy));
        else hr = HRESULT_FROM_WIN32(GetLastError());
    }
    if (FAILED(hr)) { data->Release(); return hr; }
    *object = data;
    return S_OK;
}

class DropTarget final : public IDropTarget {
    std::atomic<ULONG> refs{1};
    HWND window;
    Shelf& model;
    bool acceptable = false;
    static DWORD copyEffect(DWORD allowed, bool ok) {
        return ok && (allowed & DROPEFFECT_COPY) ? DROPEFFECT_COPY : DROPEFFECT_NONE;
    }
public:
    DropTarget(HWND window, Shelf& model) : window(window), model(model) {}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void** result) override {
        if (!result) return E_POINTER;
        *result = nullptr;
        if (iid == IID_IUnknown || iid == IID_IDropTarget) { *result = static_cast<IDropTarget*>(this); AddRef(); return S_OK; }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++refs; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG count = --refs; if (!count) delete this; return count; }
    HRESULT STDMETHODCALLTYPE DragEnter(IDataObject* data, DWORD, POINTL, DWORD* effect) override {
        if (!effect) return E_POINTER;
        auto format = hdropFormat();
        acceptable = data && data->QueryGetData(&format) == S_OK;
        *effect = copyEffect(*effect, acceptable);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE DragOver(DWORD, POINTL, DWORD* effect) override {
        if (!effect) return E_POINTER;
        *effect = copyEffect(*effect, acceptable);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE DragLeave() override { acceptable = false; return S_OK; }
    HRESULT STDMETHODCALLTYPE Drop(IDataObject* data, DWORD, POINTL, DWORD* effect) override {
        if (!effect) return E_POINTER;
        auto allowed = *effect;
        *effect = DROPEFFECT_NONE;
        if (allowed & DROPEFFECT_COPY) {
            auto paths = readFilePaths(data);
            if (!paths.empty()) {
                size_t added = model.add(paths);
                *effect = DROPEFFECT_COPY;
                if (window) {
                    status = std::to_wstring(added) + L" new references; originals left in place.";
                    PostMessageW(window, REFRESH_LIST, 0, 0);
                }
            }
        }
        acceptable = false;
        return S_OK;
    }
};

class DropSource final : public IDropSource {
    std::atomic<ULONG> refs{1};
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void** result) override {
        if (!result) return E_POINTER;
        *result = nullptr;
        if (iid == IID_IUnknown || iid == IID_IDropSource) { *result = static_cast<IDropSource*>(this); AddRef(); return S_OK; }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++refs; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG count = --refs; if (!count) delete this; return count; }
    HRESULT STDMETHODCALLTYPE QueryContinueDrag(BOOL escape, DWORD keys) override {
        if (escape || (keys & MK_RBUTTON)) return DRAGDROP_S_CANCEL;
        return (keys & MK_LBUTTON) ? S_OK : DRAGDROP_S_DROP;
    }
    HRESULT STDMETHODCALLTYPE GiveFeedback(DWORD) override { return DRAGDROP_S_USEDEFAULTCURSORS; }
};

std::vector<int> selectedRows() {
    int count = static_cast<int>(SendMessageW(listBox, LB_GETSELCOUNT, 0, 0));
    if (count <= 0) return {};
    std::vector<int> rows(count);
    SendMessageW(listBox, LB_GETSELITEMS, count, reinterpret_cast<LPARAM>(rows.data()));
    return rows;
}

void updateList(bool inspect = false) {
    if (inspect) shelf.refresh();
    SendMessageW(listBox, WM_SETREDRAW, FALSE, 0);
    SendMessageW(listBox, LB_RESETCONTENT, 0, 0);
    for (const auto& item : shelf.entries) {
        std::wstring line;
        if (item.attributes == INVALID_FILE_ATTRIBUTES && inspect) line = L"[Unavailable] ";
        else if (item.attributes != INVALID_FILE_ATTRIBUTES && (item.attributes & FILE_ATTRIBUTE_DIRECTORY)) line = L"[Folder] ";
        size_t lastSeparator = item.path.find_last_of(L"\\/");
        line += lastSeparator == std::wstring::npos ? item.path : item.path.substr(lastSeparator + 1);
        SendMessageW(listBox, LB_ADDSTRING, 0, reinterpret_cast<LPARAM>(line.c_str()));
    }
    SendMessageW(listBox, WM_SETREDRAW, TRUE, 0);
    InvalidateRect(listBox, nullptr, TRUE);
    std::wstring text = std::to_wstring(shelf.entries.size()) + L" references  |  " + status;
    SetWindowTextW(statusLine, text.c_str());
}
void dragReferences(bool all) {
    std::vector<std::wstring> paths;
    if (all) {
        for (const auto& entry : shelf.entries) paths.push_back(entry.path);
    } else {
        for (int i : selectedRows()) if (i >= 0 && static_cast<size_t>(i) < shelf.entries.size()) paths.push_back(shelf.entries[i].path);
    }
    if (paths.empty()) return;
    IDataObject* data = nullptr;
    if (FAILED(createFileObject(paths, &data))) { status = L"Unable to prepare file drag."; updateList(); return; }
    auto source = new DropSource;
    DWORD effect = DROPEFFECT_NONE;
    HRESULT result = DoDragDrop(data, source, DROPEFFECT_COPY, &effect);
    source->Release();
    data->Release();
    status = result == DRAGDROP_S_DROP && effect == DROPEFFECT_COPY
        ? L"Copy drop accepted." : L"Drop canceled or target refused copy.";
    // A drop never removes or changes the originals or their shelf references.
    SetWindowTextW(statusLine, status.c_str());
}
struct DragGesture {
    bool armed = false;
    POINT point{};
    std::vector<int> previousSelection;
};
DragGesture listDrag, allDrag;
LRESULT CALLBACK dragSubclass(HWND window, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR, DWORD_PTR all) {
    auto& gesture = all ? allDrag : listDrag;
    if (msg == WM_LBUTTONDOWN) {
        gesture.point = {GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
        gesture.previousSelection.clear();
        if (!all && !(wp & (MK_CONTROL | MK_SHIFT))) {
            DWORD hit = static_cast<DWORD>(SendMessageW(window, LB_ITEMFROMPOINT, 0, lp));
            int row = LOWORD(hit);
            if (!HIWORD(hit) && SendMessageW(window, LB_GETSEL, row, 0) > 0) {
                gesture.previousSelection = selectedRows();
            }
        }
        gesture.armed = true;
    } else if (msg == WM_MOUSEMOVE && gesture.armed && (wp & MK_LBUTTON)) {
        POINT current{GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
        if (abs(current.x - gesture.point.x) >= GetSystemMetrics(SM_CXDRAG) ||
            abs(current.y - gesture.point.y) >= GetSystemMetrics(SM_CYDRAG)) {
            gesture.armed = false;
            if (!all && gesture.previousSelection.size() > 1) {
                SendMessageW(window, LB_SETSEL, FALSE, -1);
                for (int row : gesture.previousSelection) SendMessageW(window, LB_SETSEL, TRUE, row);
            }
            // Release the native control's capture before entering OLE's drag loop.
            if (GetCapture() == window) ReleaseCapture();
            dragReferences(all != 0);
            return 0;
        }
    } else if (msg == WM_LBUTTONUP || msg == WM_CAPTURECHANGED || msg == WM_CANCELMODE) {
        gesture.armed = false;
    }
    return DefSubclassProc(window, msg, wp, lp);
}
HWND child(HWND parent, const wchar_t* cls, const wchar_t* text, DWORD style, int id) {
    HWND control = CreateWindowExW(0, cls, text, WS_CHILD | WS_VISIBLE | style, 0, 0, 0, 0, parent,
        reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)), GetModuleHandleW(nullptr), nullptr);
    SendMessageW(control, WM_SETFONT, reinterpret_cast<WPARAM>(uiFont), TRUE);
    return control;
}
void layout(HWND window) {
    RECT rect{};
    GetClientRect(window, &rect);
    UINT dpi = GetDpiForWindow(window);
    auto scale = [dpi](int dip) { return MulDiv(dip, dpi, 96); };
    int margin = scale(14), width = std::max(1, static_cast<int>(rect.right) - margin * 2), buttonWidth = (width - scale(18)) / 4;
    MoveWindow(heading, margin, scale(12), width, scale(25), TRUE);
    MoveWindow(hint, margin, scale(40), width, scale(26), TRUE);
    MoveWindow(listBox, margin, scale(72), width, std::max(1, static_cast<int>(rect.bottom) - scale(138)), TRUE);
    int bottom = rect.bottom - scale(56);
    MoveWindow(removeButton, margin, bottom, buttonWidth, scale(29), TRUE);
    MoveWindow(clearButton, margin + buttonWidth + scale(6), bottom, buttonWidth, scale(29), TRUE);
    MoveWindow(refreshButton, margin + (buttonWidth + scale(6)) * 2, bottom, buttonWidth, scale(29), TRUE);
    MoveWindow(dragButton, margin + (buttonWidth + scale(6)) * 3, bottom, buttonWidth, scale(29), TRUE);
    MoveWindow(statusLine, margin, rect.bottom - scale(20), width, scale(18), TRUE);
}
LRESULT CALLBACK windowProc(HWND window, UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
    case WM_CREATE: {
        UINT dpi = GetDpiForWindow(window);
        uiFont = CreateFontW(-MulDiv(15, dpi, 96), 0, 0, 0, FW_NORMAL, 0, 0, 0,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
        heading = child(window, L"STATIC", L"FILE SHELF / Native Lab", SS_LEFT, 0);
        hint = child(window, L"STATIC", L"Drop paths here. Hold and drag selected rows or Drag all.", SS_LEFT, 0);
        listBox = child(window, L"LISTBOX", L"", LBS_EXTENDEDSEL | LBS_NOTIFY | LBS_NOINTEGRALHEIGHT | WS_VSCROLL | WS_HSCROLL | WS_TABSTOP, LIST_ID);
        removeButton = child(window, L"BUTTON", L"Remove", BS_OWNERDRAW | WS_TABSTOP, REMOVE_ID);
        clearButton = child(window, L"BUTTON", L"Clear", BS_OWNERDRAW | WS_TABSTOP, CLEAR_ID);
        refreshButton = child(window, L"BUTTON", L"Check paths", BS_OWNERDRAW | WS_TABSTOP, REFRESH_ID);
        dragButton = child(window, L"BUTTON", L"Drag all", BS_OWNERDRAW | WS_TABSTOP, DRAG_ID);
        statusLine = child(window, L"STATIC", L"", SS_LEFT, 0);
        SetWindowSubclass(listBox, dragSubclass, 1, 0);
        SetWindowSubclass(dragButton, dragSubclass, 1, 1);
        BOOL dark = TRUE;
        DwmSetWindowAttribute(window, 20, &dark, sizeof(dark));
        DWORD rounded = 2;
        DwmSetWindowAttribute(window, 33, &rounded, sizeof(rounded));
        layout(window);
        updateList();
        return 0;
    }
    case WM_SIZE: if (listBox) layout(window); return 0;
    case WM_GETMINMAXINFO: {
        auto info = reinterpret_cast<MINMAXINFO*>(lp);
        UINT dpi = GetDpiForWindow(window);
        info->ptMinTrackSize = {MulDiv(410, dpi, 96), MulDiv(280, dpi, 96)};
        return 0;
    }
    case WM_DPICHANGED: {
        auto rect = reinterpret_cast<RECT*>(lp);
        SetWindowPos(window, nullptr, rect->left, rect->top, rect->right-rect->left, rect->bottom-rect->top, SWP_NOZORDER | SWP_NOACTIVATE);
        HFONT old = uiFont;
        uiFont = CreateFontW(-MulDiv(15, HIWORD(wp), 96), 0, 0, 0, FW_NORMAL, 0, 0, 0,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
        for (HWND control : {heading, hint, listBox, removeButton, clearButton, refreshButton, dragButton, statusLine})
            SendMessageW(control, WM_SETFONT, reinterpret_cast<WPARAM>(uiFont), TRUE);
        DeleteObject(old);
        layout(window);
        return 0;
    }
    case WM_DRAWITEM: {
        auto item = reinterpret_cast<DRAWITEMSTRUCT*>(lp);
        if (item->CtlType != ODT_BUTTON) break;
        RECT rect = item->rcItem;
        FillRect(item->hDC, &rect, backgroundBrush);
        COLORREF fill = item->itemState & ODS_SELECTED ? RGB(63, 68, 80) : RGB(43, 47, 56);
        HBRUSH brush = CreateSolidBrush(fill);
        HPEN pen = CreatePen(PS_SOLID, 1, RGB(85, 91, 104));
        auto oldBrush = SelectObject(item->hDC, brush);
        auto oldPen = SelectObject(item->hDC, pen);
        RoundRect(item->hDC, rect.left, rect.top, rect.right, rect.bottom, 12, 12);
        SelectObject(item->hDC, oldPen);
        SelectObject(item->hDC, oldBrush);
        DeleteObject(pen);
        DeleteObject(brush);
        wchar_t label[64]{};
        GetWindowTextW(item->hwndItem, label, 64);
        SetTextColor(item->hDC, FG);
        SetBkMode(item->hDC, TRANSPARENT);
        auto oldFont = SelectObject(item->hDC, uiFont);
        DrawTextW(item->hDC, label, -1, &rect, DT_CENTER | DT_VCENTER | DT_SINGLELINE);
        SelectObject(item->hDC, oldFont);
        if (item->itemState & ODS_FOCUS) { InflateRect(&rect, -4, -4); DrawFocusRect(item->hDC, &rect); }
        return TRUE;
    }    case WM_CTLCOLORSTATIC:
    case WM_CTLCOLORLISTBOX: {
        HDC dc = reinterpret_cast<HDC>(wp);
        SetTextColor(dc, FG);
        SetBkColor(dc, msg == WM_CTLCOLORLISTBOX ? PANEL : BG);
        return reinterpret_cast<LRESULT>(msg == WM_CTLCOLORLISTBOX ? panelBrush : backgroundBrush);
    }
    case WM_COMMAND:
        switch (LOWORD(wp)) {
        case REMOVE_ID: {
            auto rows = selectedRows();
            std::sort(rows.rbegin(), rows.rend());
            for (int row : rows) if (row >= 0 && static_cast<size_t>(row) < shelf.entries.size()) shelf.entries.erase(shelf.entries.begin() + row);
            status = L"Removed references only.";
            updateList();
            return 0;
        }
        case CLEAR_ID:
            shelf.entries.clear();
            status = L"Cleared references only.";
            updateList();
            return 0;
        case REFRESH_ID: status = L"Checked local paths; remote paths not probed."; updateList(true); return 0;
        case DRAG_ID: return 0; // Initiated by holding and dragging the button.
        case LIST_ID:
            if (HIWORD(wp) == LBN_DBLCLK) {
                int row = static_cast<int>(SendMessageW(listBox, LB_GETCARETINDEX, 0, 0));
                if (row >= 0 && static_cast<size_t>(row) < shelf.entries.size())
                    ShellExecuteW(window, L"open", shelf.entries[row].path.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
            }
            return 0;
        }
        break;
    case REFRESH_LIST: updateList(); return 0;
    case WM_DESTROY:
        if (listBox) RemoveWindowSubclass(listBox, dragSubclass, 1);
        if (dragButton) RemoveWindowSubclass(dragButton, dragSubclass, 1);
        RevokeDragDrop(window);
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(window, msg, wp, lp);
}

bool selfTest(const std::vector<std::wstring>& fixturePaths) {
    Shelf model;
    auto target = new DropTarget(nullptr, model);
    const std::vector<std::wstring> defaultPaths{L"C:\\Lab\\alpha.txt", L"C:\\Lab\\\u8bfe\u7a0b.zip", L"D:\\Lab\\folder", L"C:\\lab\\ALPHA.TXT"};
    const auto& paths = fixturePaths.empty() ? defaultPaths : fixturePaths;
    IDataObject* data = nullptr;
    HRESULT hr = createFileObject(paths, &data);
    if (FAILED(hr)) { wprintf(L"FAIL createFileObject 0x%08lx\n", hr); target->Release(); return false; }
    bool ok = readFilePaths(data) == paths;
    DWORD move = DROPEFFECT_MOVE;
    target->DragEnter(data, 0, {}, &move);
    ok &= move == DROPEFFECT_NONE;
    move = DROPEFFECT_MOVE;
    target->Drop(data, 0, {}, &move);
    ok &= model.entries.empty() && move == DROPEFFECT_NONE;
    for (int i = 0; i < 50; ++i) {
        DWORD effect = DROPEFFECT_COPY | DROPEFFECT_MOVE;
        target->DragEnter(data, MK_CONTROL, {}, &effect);
        ok &= effect == DROPEFFECT_COPY;
        target->DragOver(MK_CONTROL, {}, &effect);
        ok &= effect == DROPEFFECT_COPY;
        target->Drop(data, 0, {}, &effect);
        ok &= effect == DROPEFFECT_COPY && model.entries.size() == 3;
    }
    if (!fixturePaths.empty()) {
        model.refresh();
        ok &= model.entries.size() == 3;
        ok &= std::all_of(model.entries.begin(), model.entries.end(), [](const auto& row) {
            return row.attributes != INVALID_FILE_ATTRIBUTES;
        });
        ok &= (model.entries.back().attributes & FILE_ATTRIBUTE_DIRECTORY) != 0;
    }
    auto source = new DropSource;
    ok &= source->QueryContinueDrag(FALSE, MK_LBUTTON) == S_OK;
    ok &= source->QueryContinueDrag(TRUE, MK_LBUTTON) == DRAGDROP_S_CANCEL;
    ok &= source->QueryContinueDrag(FALSE, 0) == DRAGDROP_S_DROP;
    ok &= source->QueryContinueDrag(FALSE, MK_RBUTTON) == DRAGDROP_S_CANCEL;
    source->Release();
    data->Release();
    target->Release();
    model.entries.clear();
    ok &= model.entries.empty();
    printf("%s: CF_HDROP Unicode roundtrip; 50 OLE callback drops; path dedup; copy-only; cancel; reference clear.\n", ok ? "PASS" : "FAIL");
    return ok;
}

bool shellCopyTest(const std::wstring& destination, const std::vector<std::wstring>& paths) {
    // The test accepts only explicit, small fixture files, never a user directory
    // or the sparse stress fixture. The production drag path has no file-size limit.
    if (paths.empty() || paths.size() > 8) return false;
    for (const auto& path : paths) {
        WIN32_FILE_ATTRIBUTE_DATA info{};
        if (!GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &info) ||
            (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) || info.nFileSizeHigh || info.nFileSizeLow > 1024 * 1024) return false;
    }
    printf("stage: create target shell item\n"); fflush(stdout);
    IShellItem* folder = nullptr;
    HRESULT hr = SHCreateItemFromParsingName(destination.c_str(), nullptr, IID_PPV_ARGS(&folder));
    if (FAILED(hr)) { printf("Shell folder creation failed 0x%08lx\n", hr); return false; }
    printf("stage: bind folder drop handler\n"); fflush(stdout);
    IDropTarget* target = nullptr;
    hr = folder->BindToHandler(nullptr, BHID_SFUIObject, IID_PPV_ARGS(&target));
    folder->Release();
    if (FAILED(hr)) { printf("Shell drop target unavailable 0x%08lx\n", hr); return false; }
    IDataObject* data = nullptr;
    hr = createFileObject(paths, &data);
    if (FAILED(hr)) { target->Release(); return false; }
    printf("stage: enter folder drop handler\n"); fflush(stdout);
    DWORD effect = DROPEFFECT_COPY;
    hr = target->DragEnter(data, MK_CONTROL, {}, &effect);
    if (SUCCEEDED(hr) && effect == DROPEFFECT_COPY) {
        effect = DROPEFFECT_COPY;
        hr = target->DragOver(MK_CONTROL, {}, &effect);
    }
    if (SUCCEEDED(hr) && effect == DROPEFFECT_COPY) {
        effect = DROPEFFECT_COPY;
        printf("stage: perform folder drop\n"); fflush(stdout);
        hr = target->Drop(data, MK_CONTROL, {}, &effect);
    } else {
        target->DragLeave();
    }
    data->Release();
    target->Release();
    printf("Shell IDropTarget result=0x%08lx effect=%lu\n", hr, effect);
    return SUCCEEDED(hr) && effect == DROPEFFECT_COPY;
}
int wmain(int argc, wchar_t** argv) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    HRESULT ole = OleInitialize(nullptr);
    if (FAILED(ole)) return 1;
    if (argc >= 4 && wcscmp(argv[1], L"--shell-copy-test") == 0) {
        std::vector<std::wstring> paths;
        for (int i = 3; i < argc; ++i) paths.emplace_back(argv[i]);
        bool ok = shellCopyTest(argv[2], paths);
        OleUninitialize();
        return ok ? 0 : 6;
    }
    if (argc >= 2 && wcscmp(argv[1], L"--self-test") == 0) {
        if (argc != 2 && argc != 6) { OleUninitialize(); return 5; }
        std::vector<std::wstring> fixtures;
        for (int i = 2; i < argc; ++i) fixtures.emplace_back(argv[i]);
        bool ok = selfTest(fixtures);
        OleUninitialize();
        return ok ? 0 : 2;
    }
    if (argc >= 2 && wcscmp(argv[1], L"--add") == 0) {
        std::vector<std::wstring> paths;
        for (int i = 2; i < argc; ++i) paths.emplace_back(argv[i]);
        shelf.add(paths);
    }
    INITCOMMONCONTROLSEX common{sizeof(common), ICC_STANDARD_CLASSES};
    InitCommonControlsEx(&common);
    backgroundBrush = CreateSolidBrush(BG);
    panelBrush = CreateSolidBrush(PANEL);
    WNDCLASSW cls{};
    cls.lpfnWndProc = windowProc;
    cls.hInstance = GetModuleHandleW(nullptr);
    cls.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    cls.hbrBackground = backgroundBrush;
    cls.lpszClassName = L"AevoraFileShelfLab";
    RegisterClassW(&cls);
    UINT dpi = GetDpiForSystem();
    HWND window = CreateWindowExW(WS_EX_TOOLWINDOW, cls.lpszClassName, L"Aevora File Shelf — independent prototype",
        WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT, MulDiv(520, dpi, 96), MulDiv(390, dpi, 96),
        nullptr, nullptr, cls.hInstance, nullptr);
    if (!window) { OleUninitialize(); return 3; }
    auto target = new DropTarget(window, shelf);
    HRESULT registration = RegisterDragDrop(window, target);
    target->Release();
    if (FAILED(registration)) { DestroyWindow(window); OleUninitialize(); return 4; }
    ShowWindow(window, SW_SHOWNOACTIVATE);
    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    DeleteObject(uiFont);
    DeleteObject(panelBrush);
    DeleteObject(backgroundBrush);
    OleUninitialize();
    return 0;
}







