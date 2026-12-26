// fliex/desktop-widget-source/workspaces/default-workspaces.json
var default_workspaces_default = {
  version: 1,
  settings: {
    columns: 4,
    iconSize: 34,
    iconGap: 14,
    groupGap: 33,
    cardOpacity: 1,
    anchor: "left",
    offsetX: 0,
    offsetY: 0,
    showTitles: true,
    showDividers: true
  },
  groups: [
    {
      id: "ai-workspace",
      name: "AI Workspace",
      icon: "\u2726",
      visible: true,
      columns: 3,
      gap: 15,
      widthRatio: 2.5588235294117645,
      items: [
        {
          id: "ai-1-opencode",
          name: "OpenCode",
          type: "application",
          target: "D:\\Environment\\npm\\node_modules\\@opencode\\cli\\bin\\opencode.exe",
          icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAGrSURBVFhH7ZbNSsNAFIX7BFrQlYQ2+DbiSyi479aNP8/hypVuBN2IgqKIOxHbbiRQaJFCEYtWEX9qY0dmcMbJvXeSmcTZ9cBHQubMnDMJaVoqTZRPDBBCgy+JQDaOWfzaY6PnjkAr4k0DGTx66arg67PdxNFXEbVrPYzz+dhSx+jqUJyvrdZkiQ24kKsSwXp4u3mKrunFit6NGgyGAdT520OU8OctgnYNgTu1wbZEJyscMug20TUTYSXILOEUnoffAvyNQvIeLjE9DsbiITL7YP3vNdXCM3YvW1crARqjfOXpKTRG+awKiHHG1CQ47uqT3kQBaDCYUxe29RFeJzMad/V99VvQazaPTxoJ4DiEe54OLpU/jvCv43v7xm8Bne/6LfJQBTbTSkC492h2XrA3E6pz6KPg4VSB1LtAwf1seUVhO58IVwXEdwBOSIP7zxcWncKJAgmx/p39x8UFQzgqwIUmF2F4HzmFS1nf1jRkcK9xAYM5mf+ihZEv8OHwWGRoyq45dRhmkppUDebQ4iaOd7ZgoE4ZhmRpiVgkL4W0TSxoy79rnwiBTGStHwgJrkqF4veSAAAAAElFTkSuQmCC",
          args: '"E:\\Code\\In-ClassExercise"',
          workingDir: "E:\\Code\\In-ClassExercise"
        },
        {
          id: "ai-2-orca",
          name: "Orca",
          type: "application",
          target: "C:\\Users\\25739\\AppData\\Local\\Programs\\orca\\Orca.exe",
          icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAVLSURBVFhHvZd/SBtJFMeTxsbdbMQf0aQa1GqqsStNTdQaE6NpNWY9azmxCkURpFbEUku16R9qrXqCqCkU1PYPIdL/itQf2FhbBOEU6V8Hh5yHINIDoT08lTvltMdC3/GGxjYb77Sp7cCH7E7evPedeTOzMyKRbxGLRCJJX1+f8vHjxwaXy2UdHBy0P3r0iOvv7+cePHjAOZ1Orquri2tvb+eam1s4h8PB3bx5k6utreWqqqq48vJyrrS01H7p0qUcjuP0JpMpAn1+8P3f5eLFi7TT6Wy8cePG0pUrV94XFhaCzWaDCxcuEM6fP0+wWq2Qk5MD2dnZBIvFAllZWWA2m8FkMkFmZiYYjcY9MjMz35vNpkWLxVKvUqkoYVxSGhoawltaWn5E56mpqV+F9PR0FDqdlJQU6hU8MDBQ2tra+hyVCxsdNWlpaShiRCQSHffEFzudzu/tdjvo9fpvAorIyMiwe+aExOFwPNHpdPAtOXfu3NCHiSmSXr169dfk5GT4EnB48ZdlWZ//9sOgN/zkSQNVXl7+h1arhS+hoaHBp+7/0Ol0qzj9iICysrKdU6dOwZdw9+5diI+PJ8+4ZNvb2+H+/ftQUFDgY4skJydvegTQxcXFfFxcHPhLSkoK1NXVQWxsLJlgb968gdXVVZiamoKSkhI4efKkT5ukpKRt7DwRUFRUxMfExIC/VFVVgcFggOjoaPKOAaOiooDjOGhqaoKenh7o7e2Frq4uaGtrg+rqakhMTPwooKCggFer1eAvt2/fhhMnTuy95+fnw6tXr+Ddu3eE3d1dws7ODqysrEBxcTGm4aMAm83GowN/iIqKhPr6elAqleT92rVrsLm5Cdvb27C1tbXH27dvoa+vD3sO4eHhkJCQ8FGA1WrlIyIiwB9w/8/LywOFQgFlZWWwvr4OGxsb5HdtbQ2Wl5fB6XSStR8SEkLssJ1XCsxmMx8WFgb+gPnEHmHPcHg9E3B6epqMBqYkKCiIBA8NDd1r5yUgPT2dDw4OBn/AIHK5HPr7++H169ekxzjxGIYhYHBhG8RLwNmzZ3l08rlg73CZ4ZAuLS3B4uIiGW6pVAoymczH/lO8BLAsy9M0DZ9LaWkpWW6XL1+GhYUFmJycJEMdGBjoYyvES4BGo+FR9eeAE+/hw4dw7NgxGBgYgNnZWXJIwXeh7X54rYLo6GheIpGASqWCxsZG6O7uhpqaGvLRQGN0imBOcY27XC6Yn5+HyspKoCgK5ubmoLOzE0QiEbFDXwfhJUClUvEJCQnw4sULGB8fh5GRERgdHYWXL1+SuuHhYVI3MzND6iYmJmBsbAw0Gg05oqFNZGQkEXBYvDYihULB37p1i3xAOjo6CPiM22Zrays0NzfDnTt34Pr162QXO336NAQEBBBH9+7dg4qKCp8AB+E1B0JCQv4RGhwGHO7BwUGSBuF/B6HVav/yCKCCgoL+FBocBjx84CFWWH8YWJb9fe88IJPJfhMaHAbcB4R1h0Wn0y15BEhpmp4RGnxtjEbjc8+RTCKXy1vEYrGP0dcCN6LCwsJGz6FUTFFUDEVRmBMf46MGO6rX61dZlo369KomZeTyIqlU+rewwVGCwbVa7VZ+fj7eCfYuJp5CMQyTR9P0L7hTHVVK0A/uGfjBysjI+Dk3NzfHs/z2K8fFYrFCLpcXMQzTKZPJhmQy2VOapp8xDOMODg52K8LC3Eql0q1Wq92xsbFujUbj1mq1bpZl3WfOnHGnpKS4DQaDOy0t7ZnRaHxqsViGbDbbD3a7/TuJRBK2X8+FhVzPPxjiMkFQsT942qOvfa/n/wLtrxKcY+lsSQAAAABJRU5ErkJggg==",
          args: "",
          workingDir: ""
        },
        {
          id: "ai-3-codex",
          name: "Codex",
          type: "application",
          target: "shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App",
          icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAkbSURBVFhH1VZ7VIzrGs+29zoHx3YWm7MQlVKR6Z4uU4aJdNFMN03UNGa6abobTVO6l6SLSiE6UY5Lyi0niZBcYjuDIUckUkdSTIXu7fqd9SbW1s4+trP/OOe31vut71vv9z7P73l+z/O+r4zM/xMAfDM0NPSHlpaWP9XW1n7f2Ng4oaKi4tvR//3uADC+ra1tSm9vrwoAGgBrAEwAywGov3j7djqA76Kior4hA8C40Ta+GgC+7erqmjXiLPD58xeZFZeqjp47f/nko0dP9gKIBODY1dVlAIBCCAFQedbaOrOpqWkiydpom18Msrizs3Mmifjhw9rM+MSsJ36BcQgQJMI/KBHrfaMhCk+WXqq8fh5ACiEzMNAXA0AEgAPApLW1laz/brTtL0JNTc1kYuTixSs5XvzwPq7Hpj4v/80lgSHb4mMSctLTMg9c2xC8tceTHzmUkpbzPCYu41WwKPFddGzGi315R641N7ekAbDr7u6WI5kcbf9XQYoLgGJd3dMQj/Wh3evcQ5uTMgtWAyARaQFwevu2My0mfntD4MYksLnCAVde6FM3r8hqNi+k3ZUbAk/v0K6ysxePkHppbm6e8UW1QdL+6hUmS6VSNQDs9IzcH1lr/bFn33EPALIkor6+ni179x2+4r4+tJ/NFQ55+ESfyd1/2vVV+wD9cb3UsODUTT1BWEaoM0cgdXL2xZmz5/cA0KmoqPjjaH+fgDBsbGycCsAYgEAiqS7huW8c8vTedGck6lXFxWeO8v3CO9a4BIHjJrqXmJrnC2AZ0by9vW0LACEACwDy2bnHuA4s714OL6i1r69vLYA/j/b5CUh/AzCSSqXxwcLox1YMzqC9ozc2CuNOAVDN2pmb4MDiw5mz4XVE3I6kl+09pkSK7u7OtMysXLGTs89QQFBk861bkgMAAgjhiOiU0wxbN+TtL0wCMF1GRmZsGQoLC8cTzd+8eSNwdlnfvNTUAb6B0dVMO3cECqKLASjHxqfvZK31Q3HJhRwiBYDo4uKyKg4vqMvSmgOXdYI6pr3XW6YdD1ExSfe6u7t3NjQ2HbNYxUZIWEIRgL98loBYLCY9SxMER14zMrFGsGjr9pb2Tq65lTP8AyPeE4hL28W0c0Pt4yelD2oeFXj7CF+SedZafm/p2cslANb8Nb+E7eTiX0E3c4KtPbd7T05+jZkFC4Lg2DIii4zM6vGjfQ8DwJT792s8lyxlwMaBd4tk45akmrV8JQu+AZtOEgIRMcnZVgxX+AeEvbJc5QwzC+cOO0dvqTWTg8jIxLvPX7wgmXEjNRG9JSdopZXLI6qJNZYss0Xa9j1kr1haXi6eMto3wThSICnbdiQZGlsiIiY5HcC0H8W319LotvDxE5HoFkVEbc1eYe6EJXT7AXsW/2jy7lN6MekFeraO/GPGNOaQhZVTf3b2XgmArQAYza96lnrww9OoSxi9FpaO7c+eNYaTQIjcYxGYFCSIytI3NMeBQ0XxpN9v/OOuA/mOjEq8DGD15i0ZBbRltkhN35cKYPKHxeQ9OT031WQpE1o6pmDYOHecPHmaFC5pXUXhphQhRXMJ1rn53CZbukQimfSp+/cExoeEbo7U1jNF9p68/QDUTpddWaGtawouz68BwI7CouKqxQZmKCoqCSKEZWRkyD5PDp9JBYXFgcY0a/DcBRL6itX/Uteigcvj35NKpeYA5jJsOZe1dGi4cVPsQ+T+BQHyOFxUakbRNBny8Ax8SPr6wYN6Q2sbXpmWDh22duw3GwThTYsNVuDcuUvbCEGx+MkUsVg8hchTUXk1ZbGhGWIT0rJIlDb26yQUTROcLa8kZ8K06PjUZA0tE8TGJ5PsEQK/6AaShclW1uwSNYoRzpRdLAXg3TMA0w2hKWF6hub1ahQqNLVpOHaihMz5A7AFYEN6/nRp+UUyJwiJygag4OMnPKStS8fFyipCQDb/b0UJFA1j+PqLCMGJYxIgj+ILN+jGNKuXmlrG2Jd/6CaAOLKhPK6XmnO9QnbpGZh1LFxkAGFo9CNpW8fxjo6OfGFIZLW6JnWQEBQEDxNQ5rn5FlE0qISAFwCDjMzdBaoLF0Moig8lco9FgIDoOSM4JOaw/Dx1zJFTA4O55nX5+cpjAIjuVldvVAdv2Bh9b4GaPoyoK3qpxuYDSso6Awwbdq26pgkCgkJ3A5jv5u5XuHCRPiSS6kQAG1Y7rqtXVtXrP37qMm3E15gEiAzTWCzuCZUFuhCFJVxYQDGSKqvqwNMroK6urp4UZ/LfT5eXGBmb9ygp60BH3+z23oOl/MorNxMXqunDN1C0E4DSOp53EYm4/6fB4v0HCi/JKVBgac0+DGDC55wTEAITHFm8vHlKGrh/vzbubs1LBo3ucEROQX1QV4/Wv4rBej1n7gKoUajPfQJiYnsGQAfgcKny6iElZS1w3XyTSQ1w3fxOKKtqwy8gpElpviZ09Jf/82jZPdUPfkb5/YjhCaEo3ld2jirCwmMrR+5/CqGx2XaauqbXFZS0Oy2ZnNzrt+ssR069sIMHi85QqWbvlFV1scaF702uZHwfwdlZs5UxV05taLGRRXlW3gW1n/v4HIYnW1qguEidWqe6QPunhw8f5wHgAaB294MmvtfgOEJqY9X1m4XWTFbTzNnKUFbVb1jjKvCtq2udTzLCtF3zaL6KTkdi+n7uyJ7x0f5/wvBP3gGxrnPl1QY1tahdxcVl5CDZDiCWjPqGxqKAwJCGmbPnQ3buwh5HZ+99YkmzPik+0pZ37tzfJSe/ECvM7fNHbkFk/KbLKamFcWt5Gz0UFDXbZsmqwMCI3sdkOr1eudLm3TzFRZgw8Qe4sL2auvtAio49cgkVPn3WlLtYn9Yhr0Bpy84/bjhi7zc5/4DhTMSmnqBQl9mnKqroXZdT0Hgir6h9W0t3eYWCovpP2jrUnojIuFsHDhReyN9fUBEQKKqZr6I5KDtXtZOzXsT+uZ2vxcfFZPcqLH0xvfY1vifvjNV8D7l5Gg+n/iCHWbIqQ6Tgps+YN7hgkXGFr2AbfWTZV0U+Gp/Vr6oRU13Wb6EvNee4mVq5u/qLduuN9DnBfxX5WBgnI0MK6mNRfc7Br8393iBkooaP5PeDvH/B3f9/Cf8GQl+tkpQiQHEAAAAASUVORK5CYII=",
          args: "",
          workingDir: ""
        }
      ]
    },
    {
      id: "development",
      name: "Development",
      icon: "{ }",
      visible: true,
      columns: 4,
      gap: 11,
      widthRatio: 2.3529411764705883,
      items: [
        {
          id: "dev-1-course",
          name: "Course",
          type: "folder",
          target: "E:\\Code\\Coursework",
          icon: "builtin:grad",
          args: "",
          workingDir: ""
        },
        {
          id: "dev-2-personal",
          name: "Personal",
          type: "folder",
          target: "E:\\Code\\Personal",
          icon: "builtin:folder",
          args: "",
          workingDir: ""
        },
        {
          id: "dev-3-vs-code",
          name: "VS Code",
          type: "application",
          target: "D:\\Development\\VSCode\\Code.exe",
          icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAPXSURBVFhHtdHfT1tlGAfwh9FSoBsDiotBSVtYu0RvNJpdmHih0Qsv/Q/MLjQmtnSB0sJoy6/SOhitCya66XSy8WODtbSj0DI6k7nolvXHaU+ZiReGKZnJIOnp2d1YHnOO1rTv2vcUHN/kc/e+z/M95wXYh7w6vPqWfnrjXtvUgy3Npc1HmslfPeSZfYuwXGaP8mCPonz0Nh67/ljUsbC90/7Vb5fJ8881r4xGP5LZ1niwrWGePvi4SMf89o52P4poBiJG6F9Dkj7Il9R+dXtH52HfIefsKWpHxACnbmAp+gBf1tHZR5vkrF1HZYssQN8qlqNf5KnIebtKc39knlxI0vl5KnJmRdHZQqrDp8Kr0BtBKTofTyUOVHkz38AX6yhQejN3dB5WRS7NR1he2xu+D9YwVoJcSAKVJ3MevBksVO3N8GoP+0HJ5daV+2AJo5RqywqvG1kz6a7xSAP1HvYX8GSwlJYJdiy/XN0XOl5jDW9CzwpKEUoK5xFReXSBRxo4OMGGYYLFcurG0z+rB6PvH+hZzoF5GaUctoauCH9KKC0WmM8hDQjvrTjDrsMZFssaY55C7w0Ec6isA+ZQ7oh16dPCJ0PEenIhSTwolhhPr8M4i1T2WwjdoWcozEvrL1muHy9c/l+BqzmkKbpwaCw9B2NppBq+i9C9jNC1JDpkXppr7Qk0Fw36N4hY13ElhzTkHTh4OjULp9NI5UogWFaxsStgIe8XRiwwl0Ma8g4ou4Mz4LiN8HlKUoOLkSpQ2zGbQ5qiC8qu4AycDKKo7yaCOyVJ6U7NtLpT5Z6gsgKt5kCz/GSABVMAi/RGEVwpSXJ3im1xMW+WKKBon8khzT/LTYssdAawJHMEwZl4CqMM0lSNMlyji/n4mQLTOaQBhWlxCYyLWI680/9T09Ddd6ucDAdOBqXUOZnpVjcjPgki1rRf5pAGhAVg9GMp9Z1+Z/5rGkeSb1Q7mT9gJIlSZM5kWjhfUYFao+9LMPixUJXBzzWYfO8V/k4hDUOJJtlwMg3DSZRSNZLkmtzMJ9pLHNKIgxUG3yR85kOBzOC71WC81kQuz0coUV1hCYF2iqMi51cUoYR8KBGEoQRK0f7AUZGzdxX5YGIKBhNIo73IUZEzdx2ZIz4FA3EsR3ORoyLn7Sk1jvgJcMSxFM33XFlt57Y2yFl7jtwePwH2OJI032VLaju//aRl4ve3yTn/KzJb7EOwxbJgi2Ge5kK2SNu5rSct3gffknefW2S22OvQH8tCfwxlAylUX8iKXv56nxcXpe/ea0fO/vnjC2c3/3px8uFDlWfDRR7J52++l/Lzcjy2EAAAAABJRU5ErkJggg==",
          args: "",
          workingDir: ""
        },
        {
          id: "dev-4-terminal",
          name: "Terminal",
          type: "application",
          target: "shell:AppsFolder\\Microsoft.WindowsTerminal_8wekyb3d8bbwe!App",
          icon: "builtin:terminal",
          args: "",
          workingDir: ""
        }
      ]
    }
  ]
};

// fliex/desktop-widget-source/workspaces/model.ts
var WORKSPACE_CONFIG_VERSION = 1;
var ITEM_TYPES = ["application", "folder", "file", "url", "command"];
var DEFAULT_SETTINGS = {
  columns: 4,
  iconSize: 34,
  iconGap: 14,
  groupGap: 33,
  cardOpacity: 1,
  anchor: "left",
  offsetX: 0,
  offsetY: 0,
  showTitles: true,
  showDividers: true
};
var DEFAULT_GROUP_ICON = "\u2726";
var DEFAULT_WIDTH_RATIO = 80 / 34;
var BUILTIN_ICONS = {
  grad: "builtin:grad",
  folder: "builtin:folder",
  terminal: "builtin:terminal",
  file: "builtin:file",
  url: "builtin:url",
  app: "builtin:app",
  command: "builtin:command"
};
function cloneConfig(value) {
  return JSON.parse(JSON.stringify(value));
}
function createId(prefix = "id") {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) {
    return `${prefix}-${cryptoObj.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function isWorkspaceItemType(value) {
  return typeof value === "string" && ITEM_TYPES.includes(value);
}
function clampNumber(value, min, max, fallback) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}
function asString(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}
function asBoolean(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}
function normalizeIcon(value, fallback) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith("data:") && trimmed.length > 256 * 1024) return fallback;
  return trimmed.slice(0, 32e3);
}
function inferItemType(target, hint) {
  const value = (target || "").trim();
  if (/^https?:\/\//i.test(value)) return "url";
  if (/^shell:appsFolder\\/i.test(value)) return "application";
  if (/^(cmd|command|shell):/i.test(value) && !/^shell:appsFolder\\/i.test(value)) {
    if (!/^cmd:/i.test(value)) return "file";
  }
  if (/^cmd:/i.test(value)) return "command";
  if (hint?.isDirectory) return "folder";
  const withoutTrailing = value.replace(/[\\/]+$/, "");
  const base = withoutTrailing.split(/[\\/]/).pop() || "";
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  if (["exe", "lnk", "msc", "bat", "cmd", "com", "ps1"].includes(ext)) return "application";
  if (!ext) return "folder";
  if (["url", "webloc"].includes(ext)) return "url";
  return "file";
}
function nameFromTarget(target, type) {
  const value = (target || "").trim();
  if (!value) return "\u672A\u547D\u540D";
  if (type === "url" || /^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const path = url.pathname.replace(/\/+$/, "");
      const last = path.split("/").pop();
      return last || url.hostname;
    } catch {
      return value;
    }
  }
  const cleaned = value.replace(/[\\/]+$/, "");
  const base = cleaned.split(/[\\/]/).pop() || cleaned;
  if (/\.(exe|lnk|bat|cmd|com)$/i.test(base)) return base.replace(/\.[^.]+$/, "");
  return base;
}
function defaultIconFor(item) {
  if (item.type === "folder") {
    return /(^|[\\/])course(work)?$/i.test(item.target.replace(/[\\/]+$/, "")) || /^course$/i.test(item.name) ? BUILTIN_ICONS.grad : BUILTIN_ICONS.folder;
  }
  if (item.type === "file") return BUILTIN_ICONS.file;
  if (item.type === "url") return BUILTIN_ICONS.url;
  if (item.type === "command") return BUILTIN_ICONS.command;
  if (/terminal/i.test(item.name)) return BUILTIN_ICONS.terminal;
  return BUILTIN_ICONS.app;
}
function createDefaultSettings() {
  return { ...DEFAULT_SETTINGS };
}
function createEmptyConfig() {
  return {
    version: WORKSPACE_CONFIG_VERSION,
    settings: createDefaultSettings(),
    groups: []
  };
}
function createItemFromTarget(target, options = {}) {
  const trimmed = target.trim();
  const type = options.type ?? inferItemType(trimmed, { isDirectory: options.isDirectory });
  const name = (options.name || nameFromTarget(trimmed, type) || "\u672A\u547D\u540D").trim();
  const item = {
    id: createId("item"),
    name,
    type,
    target: trimmed,
    icon: options.icon ?? "",
    args: options.args ?? "",
    workingDir: options.workingDir ?? ""
  };
  if (!item.icon) item.icon = defaultIconFor(item);
  return item;
}
function normalizeItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw;
  const target = asString(entry.target ?? entry.path).trim();
  if (!target) return null;
  const type = isWorkspaceItemType(entry.type) ? entry.type : inferItemType(target);
  const name = asString(entry.name ?? entry.displayName, "").trim() || nameFromTarget(target, type);
  const item = {
    id: asString(entry.id, "").trim() || createId("item"),
    name,
    type,
    target,
    icon: normalizeIcon(entry.icon, ""),
    args: asString(entry.args, ""),
    workingDir: asString(entry.workingDir ?? entry.working_dir ?? entry.cwd, "")
  };
  if (!item.icon) item.icon = defaultIconFor(item);
  return item;
}
function normalizeGroup(raw) {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw;
  const name = asString(entry.name, "").trim();
  if (!name) return null;
  const rawItems = Array.isArray(entry.items) ? entry.items : [];
  const items = rawItems.map((item) => normalizeItem(item)).filter((item) => item !== null);
  const group = {
    id: asString(entry.id, "").trim() || createId("group"),
    name: name.slice(0, 80),
    icon: normalizeIcon(entry.icon, DEFAULT_GROUP_ICON),
    visible: asBoolean(entry.visible, true),
    items
  };
  if (entry.columns !== void 0 && entry.columns !== null) {
    group.columns = Math.round(clampNumber(entry.columns, 1, 12, DEFAULT_SETTINGS.columns));
  }
  if (entry.gap !== void 0 && entry.gap !== null) {
    group.gap = Math.round(clampNumber(entry.gap, 4, 48, DEFAULT_SETTINGS.iconGap));
  }
  if (entry.widthRatio !== void 0 && entry.widthRatio !== null) {
    group.widthRatio = clampNumber(entry.widthRatio, 1.8, 3.4, DEFAULT_WIDTH_RATIO);
  }
  return group;
}
function normalizeSettings(raw) {
  const entry = raw && typeof raw === "object" ? raw : {};
  return {
    columns: Math.round(clampNumber(entry.columns, 1, 12, DEFAULT_SETTINGS.columns)),
    iconSize: Math.round(clampNumber(entry.iconSize, 24, 96, DEFAULT_SETTINGS.iconSize)),
    iconGap: Math.round(clampNumber(entry.iconGap, 4, 48, DEFAULT_SETTINGS.iconGap)),
    groupGap: Math.round(clampNumber(entry.groupGap, 8, 96, DEFAULT_SETTINGS.groupGap)),
    cardOpacity: clampNumber(entry.cardOpacity, 0.2, 1, DEFAULT_SETTINGS.cardOpacity),
    anchor: entry.anchor === "right" ? "right" : "left",
    offsetX: Math.round(clampNumber(entry.offsetX, -2400, 2400, DEFAULT_SETTINGS.offsetX)),
    offsetY: Math.round(clampNumber(entry.offsetY, -2400, 2400, DEFAULT_SETTINGS.offsetY)),
    showTitles: asBoolean(entry.showTitles, DEFAULT_SETTINGS.showTitles),
    showDividers: asBoolean(entry.showDividers, DEFAULT_SETTINGS.showDividers)
  };
}
function normalizeConfig(raw, fallback) {
  if (!raw || typeof raw !== "object") {
    return fallback ? cloneConfig(fallback) : createEmptyConfig();
  }
  const entry = raw;
  const settings = normalizeSettings(entry.settings);
  const rawGroups = Array.isArray(entry.groups) ? entry.groups : [];
  const groups = rawGroups.map((group) => normalizeGroup(group)).filter((group) => group !== null);
  const seen = /* @__PURE__ */ new Set();
  for (const group of groups) {
    if (seen.has(group.id)) group.id = createId("group");
    seen.add(group.id);
    const seenItems = /* @__PURE__ */ new Set();
    for (const item of group.items) {
      if (seenItems.has(item.id)) item.id = createId("item");
      seenItems.add(item.id);
    }
  }
  return { version: WORKSPACE_CONFIG_VERSION, settings, groups };
}
function parseConfigJson(text, fallback) {
  try {
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("\u914D\u7F6E\u6839\u8282\u70B9\u4E0D\u662F\u5BF9\u8C61");
    }
    const formatted = raw;
    if (formatted.version !== void 0 && formatted.version !== WORKSPACE_CONFIG_VERSION) {
      throw new Error(`\u4E0D\u652F\u6301\u7684\u914D\u7F6E\u7248\u672C: ${String(formatted.version)}`);
    }
    if (!Array.isArray(formatted.groups)) {
      throw new Error("\u914D\u7F6E\u7F3A\u5C11 groups \u6570\u7EC4");
    }
    return { config: normalizeConfig(raw, fallback), ok: true };
  } catch (error) {
    return {
      config: fallback ? cloneConfig(fallback) : createEmptyConfig(),
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}
function updateGroupIn(config, groupId, updater) {
  let changed = false;
  const groups = [];
  for (const group of config.groups) {
    if (group.id !== groupId) {
      groups.push(group);
      continue;
    }
    const next = updater(cloneGroup(group));
    if (next) {
      groups.push(next);
      changed = true;
    } else {
      changed = true;
    }
  }
  return changed ? { ...config, groups } : config;
}
function cloneGroup(group) {
  return { ...group, items: group.items.map((item) => ({ ...item })) };
}
function updateSettings(config, patch) {
  return {
    ...config,
    settings: normalizeSettings({ ...config.settings, ...patch })
  };
}
function addGroup(config, input) {
  const name = (input.name || "").trim().slice(0, 80) || "\u65B0\u5DE5\u4F5C\u533A";
  const group = {
    id: createId("group"),
    name,
    icon: normalizeIcon(input.icon, DEFAULT_GROUP_ICON),
    visible: true,
    items: []
  };
  if (input.columns !== void 0) {
    group.columns = Math.round(clampNumber(input.columns, 1, 12, config.settings.columns));
  }
  if (input.gap !== void 0) {
    group.gap = Math.round(clampNumber(input.gap, 4, 48, config.settings.iconGap));
  }
  return {
    config: { ...config, groups: [...config.groups, group] },
    group
  };
}
function updateGroup(config, groupId, patch) {
  return updateGroupIn(config, groupId, (group) => {
    if (patch.name !== void 0) {
      const name = patch.name.trim().slice(0, 80);
      if (!name) throw new Error("\u5DE5\u4F5C\u533A\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A");
      group.name = name;
    }
    if (patch.icon !== void 0) group.icon = normalizeIcon(patch.icon, group.icon);
    if (patch.visible !== void 0) group.visible = patch.visible;
    if (patch.columns !== void 0) {
      if (patch.columns === null) delete group.columns;
      else group.columns = Math.round(clampNumber(patch.columns, 1, 12, config.settings.columns));
    }
    if (patch.gap !== void 0) {
      if (patch.gap === null) delete group.gap;
      else group.gap = Math.round(clampNumber(patch.gap, 4, 48, config.settings.iconGap));
    }
    if (patch.widthRatio !== void 0) {
      if (patch.widthRatio === null) delete group.widthRatio;
      else group.widthRatio = clampNumber(patch.widthRatio, 1.8, 3.4, DEFAULT_WIDTH_RATIO);
    }
    return group;
  });
}
function removeGroup(config, groupId) {
  return { ...config, groups: config.groups.filter((group) => group.id !== groupId) };
}
function moveGroup(config, groupId, delta) {
  const from = config.groups.findIndex((group2) => group2.id === groupId);
  if (from < 0) return config;
  const to = Math.max(0, Math.min(config.groups.length - 1, from + delta));
  if (to === from) return config;
  const groups = [...config.groups];
  const [group] = groups.splice(from, 1);
  if (!group) return config;
  groups.splice(to, 0, group);
  return { ...config, groups };
}
function buildItem(existing, fallbackId) {
  const target = asString(existing.target, "").trim();
  if (!target) throw new Error("\u76EE\u6807\u8DEF\u5F84\u6216\u5730\u5740\u4E0D\u80FD\u4E3A\u7A7A");
  const type = isWorkspaceItemType(existing.type) ? existing.type : inferItemType(target);
  const name = asString(existing.name, "").trim() || nameFromTarget(target, type);
  const item = {
    id: fallbackId || asString(existing.id, "").trim() || createId("item"),
    name: name.slice(0, 120),
    type,
    target,
    icon: normalizeIcon(existing.icon, ""),
    args: asString(existing.args, ""),
    workingDir: asString(existing.workingDir, "")
  };
  if (!item.icon) item.icon = defaultIconFor(item);
  return item;
}
function addItem(config, groupId, draft, index) {
  const item = buildItem(draft);
  let inserted = false;
  const next = updateGroupIn(config, groupId, (group) => {
    const at = index === void 0 ? group.items.length : Math.max(0, Math.min(group.items.length, Math.trunc(index)));
    group.items.splice(at, 0, item);
    inserted = true;
    return group;
  });
  if (!inserted) throw new Error("\u76EE\u6807\u5DE5\u4F5C\u533A\u4E0D\u5B58\u5728");
  return { config: next, item };
}
function updateItem(config, groupId, itemId, patch) {
  return updateGroupIn(config, groupId, (group) => {
    const index = group.items.findIndex((item) => item.id === itemId);
    const current = group.items[index];
    if (!current) throw new Error("\u5FEB\u6377\u5165\u53E3\u4E0D\u5B58\u5728");
    group.items[index] = buildItem({ ...current, ...patch }, current.id);
    return group;
  });
}
function removeItem(config, groupId, itemId) {
  return updateGroupIn(config, groupId, (group) => {
    group.items = group.items.filter((item) => item.id !== itemId);
    return group;
  });
}
function moveItem(config, fromGroupId, itemId, toGroupId, targetIndex) {
  const source = config.groups.find((group) => group.id === fromGroupId);
  const target = config.groups.find((group) => group.id === toGroupId);
  if (!source || !target) return config;
  const sourceIndex = source.items.findIndex((item2) => item2.id === itemId);
  if (sourceIndex < 0) return config;
  if (fromGroupId === toGroupId) {
    const items = source.items.map((item3) => ({ ...item3 }));
    const [item2] = items.splice(sourceIndex, 1);
    if (!item2) return config;
    const at = Math.max(0, Math.min(items.length, Math.trunc(targetIndex)));
    items.splice(at, 0, item2);
    return updateGroupIn(config, fromGroupId, (group) => ({ ...group, items }));
  }
  const item = source.items[sourceIndex];
  if (!item) return config;
  const next = updateGroupIn(config, fromGroupId, (group) => {
    group.items = group.items.filter((entry) => entry.id !== itemId);
    return group;
  });
  return updateGroupIn(next, toGroupId, (group) => {
    const at = Math.max(0, Math.min(group.items.length, Math.trunc(targetIndex)));
    group.items.splice(at, 0, { ...item });
    return group;
  });
}
function createItemsFromDroppedPaths(paths, options) {
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  for (const raw of paths) {
    const target = raw.trim();
    if (!target) continue;
    const key = target.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const isDirectory = options?.isDirectory?.(target) ?? (!/\.[^\\/.\s]{1,8}$/.test(target.replace(/[\\/]+$/, "")) || /[\\/]$/.test(target));
    const type = inferItemType(target, { isDirectory });
    const item = createItemFromTarget(target, {
      type: /\.lnk$/i.test(target) ? "application" : type,
      isDirectory
    });
    items.push(item);
  }
  return items;
}
function addDroppedPaths(config, groupId, paths, options) {
  let next = config;
  let targetGroupId = groupId;
  if (!targetGroupId || !next.groups.some((group) => group.id === targetGroupId)) {
    targetGroupId = next.groups.find((group) => group.visible)?.id ?? next.groups[0]?.id ?? null;
  }
  if (!targetGroupId) {
    const created = addGroup(next, { name: "\u6211\u7684\u5DE5\u4F5C\u533A", icon: "\u2726" });
    next = created.config;
    targetGroupId = created.group.id;
  }
  const items = createItemsFromDroppedPaths(paths, options);
  for (const item of items) {
    const name = options?.names?.[item.target];
    if (name) item.name = name;
    next = addItem(next, targetGroupId, item).config;
  }
  return { config: next, added: items, groupId: targetGroupId };
}
function isValidUrl(value) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
function configSummary(config) {
  return {
    groups: config.groups.length,
    visibleGroups: config.groups.filter((group) => group.visible).length,
    items: config.groups.reduce((total, group) => total + group.items.length, 0)
  };
}

// fliex/desktop-widget-source/workspaces/ui.ts
var ITEM_TYPE_LABELS = {
  application: "\u5E94\u7528\u7A0B\u5E8F",
  folder: "\u672C\u5730\u6587\u4EF6\u5939",
  file: "\u672C\u5730\u6587\u4EF6",
  url: "\u7F51\u9875\u94FE\u63A5",
  command: "\u7EC8\u7AEF\u547D\u4EE4"
};
var TARGET_PLACEHOLDERS = {
  application: "\u4F8B\u5982 C:\\Program Files\\App\\app.exe \u6216 shell:AppsFolder\\\u5305ID!App",
  folder: "\u4F8B\u5982 E:\\Code\\Personal",
  file: "\u4F8B\u5982 D:\\Documents\\report.pdf",
  url: "\u4F8B\u5982 https://example.com",
  command: "\u4F8B\u5982 git status\uFF08\u5728\u6307\u5B9A\u5DE5\u4F5C\u76EE\u5F55\u4E2D\u6253\u5F00\u7EC8\u7AEF\u6267\u884C\uFF09"
};
var BUILTIN_GLYPHS = {
  grad: "\uE821",
  folder: "\uE8B7",
  file: "\uE7C3",
  url: "\uE774",
  app: "\uE71D",
  command: "\uE756"
};
var MODAL_MIN_WIDTH = 460;
var MODAL_MIN_HEIGHT = 600;
var BOTTOM_RESERVE_PX = 112;
function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function builtinHtml(key) {
  if (key === "terminal") {
    return `<span class="item-icon-glyph item-icon-terminal" aria-hidden="true">&gt;_</span>`;
  }
  const glyph = BUILTIN_GLYPHS[key] ?? BUILTIN_GLYPHS.app;
  return `<span class="item-icon-glyph" aria-hidden="true">${glyph}</span>`;
}
function defaultBuiltin(type) {
  switch (type) {
    case "folder":
      return "folder";
    case "file":
      return "file";
    case "url":
      return "url";
    case "command":
      return "command";
    default:
      return "app";
  }
}
function iconHtml(icon, type) {
  const value = (icon || "").trim();
  if (/^(data:|https?:|asset:|blob:)/i.test(value)) {
    return `<img class="item-icon-img" src="${esc(value)}" alt="" draggable="false" />`;
  }
  if (value.startsWith("builtin:")) {
    return builtinHtml(value.slice("builtin:".length));
  }
  if (value) {
    return `<span class="item-icon-text" aria-hidden="true">${esc(value)}</span>`;
  }
  return builtinHtml(defaultBuiltin(type));
}
function isExtractableIcon(icon) {
  return !icon || icon.startsWith("builtin:");
}
function isFileSystemTarget(target) {
  return /^[a-zA-Z]:[\\/]/.test(target.trim()) || target.trim().startsWith("\\\\");
}
function debounceFrame(fn) {
  let scheduled = false;
  return () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      fn();
    });
  };
}
var WorkspaceUI = class {
  platform;
  defaults;
  root;
  config;
  editing = false;
  modal = null;
  contextMenu = null;
  dragState = null;
  externalDrag = { active: false, overGroupId: null };
  layout = null;
  loadedRaw = null;
  isFirstRun = false;
  layoutSequence = 0;
  lastLayout = Promise.resolve();
  saveRunning = false;
  saveDirty = false;
  toastTimer = null;
  toastMessage = "";
  unlistenWindow = [];
  disposers = [];
  destroyed = false;
  constructor(root2, platform2, defaults) {
    this.root = root2;
    this.platform = platform2;
    this.defaults = normalizeConfig(defaults);
    this.config = createEmptyConfig();
  }
  async init() {
    this.root.classList.add("workspace-host");
    let raw = null;
    try {
      raw = await this.platform.readConfig();
    } catch (error) {
      console.warn("failed to read workspace config", error);
    }
    if (raw != null && raw.trim()) {
      const parsed = parseConfigJson(raw, this.defaults);
      if (parsed.ok) {
        this.config = parsed.config;
        this.loadedRaw = raw;
      } else {
        this.config = cloneConfig(this.defaults);
        this.isFirstRun = true;
        await this.platform.writeBackup(raw);
        this.showToast("\u5DE5\u4F5C\u533A\u914D\u7F6E\u65E0\u6CD5\u8BFB\u53D6\uFF0C\u5DF2\u8F7D\u5165\u9ED8\u8BA4\u5E03\u5C40\uFF08\u539F\u914D\u7F6E\u5DF2\u5907\u4EFD\uFF09");
      }
    } else {
      this.config = cloneConfig(this.defaults);
      this.isFirstRun = true;
    }
    this.bindRootEvents();
    this.bindWindowEvents();
    try {
      const unlisten = await this.platform.subscribeExternalDrop({
        onHover: (x, y) => this.handleExternalHover(x / window.devicePixelRatio, y / window.devicePixelRatio),
        onDrop: (paths, x, y) => this.handleExternalDrop(paths, x / window.devicePixelRatio, y / window.devicePixelRatio),
        onLeave: () => this.clearExternalDrag()
      });
      if (typeof unlisten === "function") this.disposers.push(unlisten);
    } catch (error) {
      console.warn("external drop subscription failed", error);
    }
    await this.platform.setEditing(false).catch(() => {
    });
    this.render();
    if (this.isFirstRun) {
      this.scheduleSave();
    } else if (this.loadedRaw) {
      await this.platform.writeBackup(this.loadedRaw);
    }
    if (this.toastMessage) this.showToast(this.toastMessage);
  }
  destroy() {
    this.destroyed = true;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    for (const off of this.unlistenWindow) off();
    for (const off of this.disposers) {
      try {
        off();
      } catch {
      }
    }
    this.unlistenWindow = [];
    this.disposers = [];
    this.root.innerHTML = "";
  }
  /** Wait for the pending layout/window-position calculation (used by tests). */
  settle() {
    return this.lastLayout;
  }
  /** Apply paths dropped by Tauri's native drag-drop handler. Coordinates are CSS viewport px. */
  handleExternalDrop(paths, clientX, clientY) {
    const clean = (paths || []).map((path) => String(path).trim()).filter(Boolean);
    if (!clean.length) {
      this.clearExternalDrag();
      return;
    }
    const groupId = this.groupIdAtPoint(clientX, clientY);
    const result = addDroppedPaths(this.config, groupId, clean);
    this.externalDrag = { active: false, overGroupId: null };
    if (!result.added.length) {
      this.render();
      return;
    }
    this.applyConfig(result.config);
    this.render();
    const groupName = this.config.groups.find((group) => group.id === result.groupId)?.name ?? "\u5DE5\u4F5C\u533A";
    this.showToast(`\u5DF2\u6DFB\u52A0 ${result.added.length} \u4E2A\u5FEB\u6377\u5165\u53E3\u5230\u300C${groupName}\u300D`);
    void this.extractIconsForItems(result.groupId, result.added);
  }
  handleExternalHover(clientX, clientY) {
    if (this.modal) return;
    const groupId = this.groupIdAtPoint(clientX, clientY);
    if (this.externalDrag.active && this.externalDrag.overGroupId === groupId) return;
    this.externalDrag = { active: true, overGroupId: groupId };
    this.applyDropHighlight();
  }
  clearExternalDrag() {
    if (!this.externalDrag.active && !this.externalDrag.overGroupId) return;
    this.externalDrag = { active: false, overGroupId: null };
    this.applyDropHighlight();
  }
  groupIdAtPoint(clientX, clientY) {
    const element = document.elementFromPoint(clientX, clientY);
    const groupEl = element?.closest(".workspace-group");
    if (groupEl?.dataset.groupId) return groupEl.dataset.groupId;
    const visible = this.config.groups.find((group) => group.visible) || this.config.groups[0];
    return visible?.id ?? null;
  }
  async extractIconsForItems(groupId, items) {
    let changed = false;
    for (const item of items) {
      if (item.type === "url" || item.type === "command" || !isExtractableIcon(item.icon)) continue;
      let extracted = null;
      try {
        extracted = await this.platform.extractIcon({ ...item, icon: "" });
      } catch {
        extracted = null;
      }
      if (!extracted || this.destroyed) continue;
      const target = this.config.groups.find((group) => group.id === groupId);
      const current = target?.items.find((entry) => entry.id === item.id);
      if (!current) continue;
      try {
        this.applyConfig(updateItem(this.config, groupId, item.id, { icon: extracted }));
        changed = true;
      } catch {
      }
    }
    if (changed) this.render();
  }
  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------
  applyConfig(next, options = {}) {
    this.config = normalizeConfig(next, this.defaults);
    if (options.save !== false) this.scheduleSave();
  }
  scheduleSave() {
    this.saveDirty = true;
    if (this.saveRunning) return;
    void this.flushSave();
  }
  async flushSave() {
    this.saveRunning = true;
    try {
      while (this.saveDirty) {
        this.saveDirty = false;
        const content = JSON.stringify(this.config, null, 2) + "\n";
        try {
          await this.platform.writeConfig(content);
        } catch (error) {
          console.error("failed to save workspace config", error);
          this.showToast("\u4FDD\u5B58\u5DE5\u4F5C\u533A\u914D\u7F6E\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u78C1\u76D8\u6743\u9650");
        }
      }
    } finally {
      this.saveRunning = false;
    }
  }
  async persistNow() {
    this.saveDirty = true;
    await this.flushSave();
  }
  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  render() {
    if (this.destroyed) return;
    const screen = this.platform.getScreen();
    const layout = this.computeLayout(screen);
    this.layout = layout;
    const settings = this.config.settings;
    const zoom = layout.zoom;
    const shellStyle = [
      `zoom:${zoom}`,
      `width:${layout.designWidth}px`,
      `--group-gap:${settings.groupGap}px`,
      `--icon-size:${settings.iconSize}px`,
      `--tile-radius:${Math.round(settings.iconSize * 0.47)}px`,
      `--glass-alpha:${(0.41 * settings.cardOpacity).toFixed(3)}`,
      `--glass-top-alpha:${(0.06 * settings.cardOpacity).toFixed(3)}`,
      `--glass-line-alpha:${(0.14 * Math.min(1, settings.cardOpacity + 0.2)).toFixed(3)}`
    ].join(";");
    const displayed = this.displayedGroups();
    const groupsHtml = displayed.length ? displayed.map((entry) => this.renderGroup(entry, settings)).join("") : `<div class="empty-state">${this.editing ? "\u8FD8\u6CA1\u6709\u5DE5\u4F5C\u533A\uFF0C\u70B9\u51FB\u4E0B\u65B9\u6309\u94AE\u65B0\u5EFA" : "\u53F3\u952E\u53EF\u65B0\u5EFA\u5DE5\u4F5C\u533A"}</div>`;
    const editBar = this.editing ? `<div class="edit-bar">
           <div class="edit-bar-title"><span class="edit-dot"></span>\u5DE5\u4F5C\u533A\u7F16\u8F91</div>
           <div class="edit-bar-actions">
             <button type="button" data-action="settings" title="\u5E03\u5C40\u8BBE\u7F6E">\u5E03\u5C40</button>
             <button type="button" data-action="import" title="\u4ECE JSON \u5BFC\u5165\u914D\u7F6E">\u5BFC\u5165</button>
             <button type="button" data-action="export" title="\u5BFC\u51FA JSON \u914D\u7F6E">\u5BFC\u51FA</button>
             <button type="button" data-action="reset" title="\u6062\u590D\u9ED8\u8BA4\u5E03\u5C40">\u9ED8\u8BA4</button>
             <button type="button" data-action="exit-edit" class="primary">\u5B8C\u6210</button>
           </div>
         </div>` : "";
    const addGroupHtml = this.editing ? `<button type="button" class="add-group-btn" data-action="new-group">\uFF0B \u65B0\u5EFA\u5DE5\u4F5C\u533A</button>` : "";
    const overlayHtml = `
      <div class="workspace-overlays">
        ${this.renderContextMenu()}
        ${this.renderModal()}
      </div>
      <div class="toast-host" aria-live="polite"></div>
    `;
    this.root.innerHTML = `
      <div class="workspace-shell ${this.editing ? "is-editing" : ""}" style="${shellStyle}">
        ${editBar}
        <main class="workspace-root" data-editing="${this.editing}" data-anchor="${settings.anchor}">
          ${groupsHtml}
          ${addGroupHtml}
        </main>
      </div>
      ${overlayHtml}
    `;
    if (this.toastMessage) this.showToast(this.toastMessage);
    this.positionContextMenu();
    this.applyDropHighlight();
    this.lastLayout = this.measureAndPosition();
  }
  displayedGroups() {
    if (!this.layout) return [];
    return this.layout.groups.filter((entry) => this.editing || entry.group.visible);
  }
  computeLayout(screen) {
    const settings = this.config.settings;
    const zoom = screen.zoom || 1;
    const availableCss = Math.max(200, screen.availWidth - screen.width * 0.06 - 24);
    const availableDesign = Math.max(190, availableCss / zoom);
    const groups = [...this.config.groups];
    const layoutGroups = [];
    let maxGridWidth = 0;
    for (const group of groups) {
      const ratio = group.widthRatio ?? DEFAULT_WIDTH_RATIO;
      const tileWidth = Math.max(56, Math.round(settings.iconSize * ratio));
      const tileHeight = Math.round(tileWidth * (ratio > 2.45 ? 0.954 : 0.975));
      const gap = group.gap ?? settings.iconGap;
      const desired = group.columns ?? settings.columns;
      const fitColumns = Math.max(
        1,
        Math.floor((availableDesign - 16 + gap) / (tileWidth + gap))
      );
      const columns = Math.max(1, Math.min(desired, fitColumns));
      const gridWidth = columns * tileWidth + (columns - 1) * gap;
      if (group.visible || this.editing) maxGridWidth = Math.max(maxGridWidth, gridWidth);
      layoutGroups.push({
        group,
        columns,
        tileWidth,
        tileHeight,
        gap,
        hiddenInEditor: !group.visible
      });
    }
    let designWidth = Math.max(180, maxGridWidth + 16);
    if (this.editing) designWidth = Math.max(designWidth, 300);
    return { zoom, designWidth, groups: layoutGroups, screen };
  }
  renderGroup(entry, settings) {
    const { group, columns, tileWidth, tileHeight, gap, hiddenInEditor } = entry;
    const index = this.config.groups.findIndex((candidate) => candidate.id === group.id);
    const showHeading = settings.showTitles || this.editing;
    const items = group.items.map((item) => this.renderItem(item, group)).join("");
    const editAdd = this.editing ? `<button type="button" class="add-item-tile" data-action="new-item" data-group-id="${esc(group.id)}" style="--tile-w:${tileWidth}px;--tile-h:${tileHeight}px;--tile-radius:${Math.round(settings.iconSize * 0.47)}px" title="\u6DFB\u52A0${esc(group.name)}\u5FEB\u6377\u5165\u53E3">\uFF0B</button>` : "";
    const headingHtml = showHeading ? `<div class="group-head">
           <h2 class="group-heading">
             <span class="section-icon" aria-hidden="true">${esc(group.icon || DEFAULT_GROUP_ICON)}</span>
             ${settings.showTitles ? `<span class="group-name">${esc(group.name)}</span>` : ""}
             ${settings.showTitles && settings.showDividers ? `<span class="group-divider"></span>` : ""}
             ${hiddenInEditor ? `<span class="hidden-badge">\u5DF2\u9690\u85CF</span>` : ""}
           </h2>
           ${this.editing ? this.renderGroupTools(group, index) : ""}
         </div>` : "";
    return `<section class="workspace-group ${hiddenInEditor ? "is-hidden-group" : ""}" data-group-id="${esc(group.id)}">
      ${headingHtml}
      <div class="group-grid" style="--cols:${columns};--tile-w:${tileWidth}px;--tile-h:${tileHeight}px;--tile-gap:${gap}px;--tile-radius:${Math.round(settings.iconSize * 0.47)}px">
        ${items}
        ${editAdd}
      </div>
    </section>`;
  }
  renderGroupTools(group, index) {
    const total = this.config.groups.length;
    return `<div class="group-tools">
      <button type="button" data-action="new-item" data-group-id="${esc(group.id)}" title="\u6DFB\u52A0\u5FEB\u6377\u5165\u53E3">\uFF0B</button>
      <button type="button" data-action="edit-group" data-group-id="${esc(group.id)}" title="\u7F16\u8F91\u5DE5\u4F5C\u533A">\u270E</button>
      <button type="button" data-action="move-group-up" data-group-id="${esc(group.id)}" title="\u4E0A\u79FB\u5DE5\u4F5C\u533A" ${index <= 0 ? "disabled" : ""}>\u2191</button>
      <button type="button" data-action="move-group-down" data-group-id="${esc(group.id)}" title="\u4E0B\u79FB\u5DE5\u4F5C\u533A" ${index >= total - 1 ? "disabled" : ""}>\u2193</button>
      <button type="button" data-action="toggle-group" data-group-id="${esc(group.id)}" title="${group.visible ? "\u9690\u85CF\u5DE5\u4F5C\u533A" : "\u663E\u793A\u5DE5\u4F5C\u533A"}">${group.visible ? "\u25C9" : "\u25CB"}</button>
      <button type="button" data-action="delete-group" data-group-id="${esc(group.id)}" title="\u5220\u9664\u5DE5\u4F5C\u533A" class="danger">\u2715</button>
    </div>`;
  }
  renderItem(item, group) {
    const title = `${item.name} \xB7 ${ITEM_TYPE_LABELS[item.type]}
${item.target}`;
    return `<div class="item-wrap" data-item-id="${esc(item.id)}" data-group-id="${esc(group.id)}" draggable="${this.editing ? "true" : "false"}">
      <button type="button" class="workspace-item" title="${esc(title)}" aria-label="${esc(item.name)}">
        <span class="item-icon" aria-hidden="true">${iconHtml(item.icon, item.type)}</span>
        <span class="item-label">${esc(item.name)}</span>
      </button>
      ${this.editing ? `<button type="button" class="item-edit-badge" data-action="edit-item" data-group-id="${esc(group.id)}" data-item-id="${esc(item.id)}" title="\u7F16\u8F91\u5FEB\u6377\u5165\u53E3">\u270E</button>` : ""}
    </div>`;
  }
  renderContextMenu() {
    if (!this.contextMenu) return "";
    const entries = this.menuEntries(this.contextMenu);
    if (!entries.length) return "";
    const items = entries.map((entry) => {
      if (entry.separator) return `<div class="menu-separator"></div>`;
      return `<button type="button" class="menu-item ${entry.danger ? "danger" : ""}" data-action="${esc(entry.action)}" ${entry.disabled ? "disabled" : ""}>
          <span class="menu-icon">${entry.checked ? "\u2713" : ""}</span>
          <span class="menu-label">${esc(entry.label || "")}</span>
        </button>`;
    }).join("");
    return `<div class="context-menu" role="menu" style="left:${Math.round(this.contextMenu.x)}px;top:${Math.round(this.contextMenu.y)}px">${items}</div>`;
  }
  menuEntries(context) {
    if (context.kind === "root") {
      return [
        this.editing ? { label: "\u9000\u51FA\u7F16\u8F91\u6A21\u5F0F", action: "exit-edit" } : { label: "\u8FDB\u5165\u7F16\u8F91\u6A21\u5F0F", action: "enter-edit" },
        { label: "\u65B0\u5EFA\u5DE5\u4F5C\u533A", action: "new-group" },
        { label: "\u5E03\u5C40\u8BBE\u7F6E", action: "settings" },
        { separator: true },
        { label: "\u5BFC\u5165\u914D\u7F6E", action: "import" },
        { label: "\u5BFC\u51FA\u914D\u7F6E", action: "export" },
        { label: "\u6062\u590D\u9ED8\u8BA4\u5E03\u5C40", action: "reset", danger: true }
      ];
    }
    if (context.kind === "group") {
      const index = this.config.groups.findIndex((group3) => group3.id === context.groupId);
      const group2 = this.config.groups[index];
      if (!group2) return [];
      return [
        { label: "\u6DFB\u52A0\u5FEB\u6377\u5165\u53E3", action: "new-item" },
        { label: "\u91CD\u547D\u540D\u5DE5\u4F5C\u533A / \u4FEE\u6539\u56FE\u6807", action: "edit-group" },
        { label: "\u4E0A\u79FB\u5DE5\u4F5C\u533A", action: "move-group-up", disabled: index <= 0 },
        { label: "\u4E0B\u79FB\u5DE5\u4F5C\u533A", action: "move-group-down", disabled: index >= this.config.groups.length - 1 },
        {
          label: group2.visible ? "\u9690\u85CF\u5DE5\u4F5C\u533A" : "\u663E\u793A\u5DE5\u4F5C\u533A",
          action: "toggle-group",
          checked: group2.visible
        },
        { separator: true },
        { label: "\u5220\u9664\u5DE5\u4F5C\u533A", action: "delete-group", danger: true }
      ];
    }
    const group = this.config.groups.find((entry) => entry.id === context.groupId);
    const item = group?.items.find((entry) => entry.id === context.itemId);
    if (!group || !item) return [];
    const entries = [
      { label: "\u6253\u5F00", action: "open-item" },
      { label: "\u7F16\u8F91", action: "edit-item" },
      { label: "\u66F4\u6362\u56FE\u6807", action: "edit-item" },
      { label: "\u79FB\u52A8\u81F3\u5176\u4ED6\u5DE5\u4F5C\u533A", action: "move-item-open", disabled: this.config.groups.length < 2 }
    ];
    if (isFileSystemTarget(item.target)) {
      entries.push({ label: "\u6253\u5F00\u6587\u4EF6\u6240\u5728\u4F4D\u7F6E", action: "open-location" });
    }
    entries.push({ separator: true }, { label: "\u79FB\u9664\u5FEB\u6377\u5165\u53E3", action: "delete-item", danger: true });
    return entries;
  }
  renderModal() {
    if (!this.modal) return "";
    const modal = this.modal;
    if (modal.type === "group") return this.renderGroupModal(modal);
    if (modal.type === "item") return this.renderItemModal(modal);
    if (modal.type === "settings") return this.renderSettingsModal();
    if (modal.type === "import") return this.renderImportModal();
    if (modal.type === "export") return this.renderExportModal();
    if (modal.type === "move") return this.renderMoveModal(modal);
    return this.renderConfirmModal(modal);
  }
  modalShell(title, body, footer, wide = false) {
    return `<div class="modal-backdrop" data-modal-backdrop>
      <form class="workspace-modal ${wide ? "wide" : ""}" id="workspace-modal-form" autocomplete="off">
        <header class="modal-header">
          <h3>${esc(title)}</h3>
          <button type="button" class="modal-close" data-action="modal-close" title="\u5173\u95ED">\u2715</button>
        </header>
        <div class="modal-body">${body}</div>
        <footer class="modal-footer">${footer}</footer>
      </form>
    </div>`;
  }
  renderGroupModal(modal) {
    const group = modal.mode === "edit" ? this.config.groups.find((entry) => entry.id === modal.groupId) : void 0;
    if (modal.mode === "edit" && !group) return "";
    const settings = this.config.settings;
    const body = `
      <label class="field">
        <span>\u5DE5\u4F5C\u533A\u540D\u79F0</span>
        <input name="name" type="text" maxlength="80" required value="${esc(group?.name ?? "")}" placeholder="\u4F8B\u5982 AI Workspace" />
      </label>
      <label class="field">
        <span>\u5DE5\u4F5C\u533A\u56FE\u6807</span>
        <input name="icon" type="text" maxlength="32" value="${esc(group?.icon ?? DEFAULT_GROUP_ICON)}" placeholder="\u4F8B\u5982 \u2726\u3001{ }\u3001\u{1F3AE}" />
      </label>
      <div class="field-row">
        <label class="field">
          <span>\u6BCF\u884C\u5165\u53E3\u6570\uFF08\u7559\u7A7A\u7528\u9ED8\u8BA4\uFF09</span>
          <input name="columns" type="number" min="1" max="12" step="1" value="${group?.columns ?? ""}" placeholder="\u9ED8\u8BA4 ${settings.columns}" />
        </label>
        <label class="field">
          <span>\u5165\u53E3\u95F4\u8DDD px\uFF08\u7559\u7A7A\u7528\u9ED8\u8BA4\uFF09</span>
          <input name="gap" type="number" min="4" max="48" step="1" value="${group?.gap ?? ""}" placeholder="\u9ED8\u8BA4 ${settings.iconGap}" />
        </label>
      </div>
      <label class="check-field">
        <input name="visible" type="checkbox" ${group?.visible === false ? "" : "checked"} />
        <span>\u5728\u684C\u9762\u663E\u793A\u6B64\u5DE5\u4F5C\u533A</span>
      </label>
      <p class="field-hint">\u5DE5\u4F5C\u533A\u53EA\u4FDD\u5B58\u5FEB\u6377\u5165\u53E3\u914D\u7F6E\uFF0C\u4E0D\u4F1A\u79FB\u52A8\u6216\u5220\u9664\u539F\u59CB\u6587\u4EF6\u3002</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">\u53D6\u6D88</button>
      <button type="submit" class="btn primary">${modal.mode === "new" ? "\u521B\u5EFA\u5DE5\u4F5C\u533A" : "\u4FDD\u5B58\u4FEE\u6539"}</button>
    `;
    return this.modalShell(modal.mode === "new" ? "\u65B0\u5EFA\u5DE5\u4F5C\u533A" : "\u7F16\u8F91\u5DE5\u4F5C\u533A", body, footer);
  }
  renderItemModal(modal) {
    const group = this.config.groups.find((entry) => entry.id === modal.groupId);
    const item = modal.mode === "edit" ? group?.items.find((entry) => entry.id === modal.itemId) : void 0;
    if (modal.mode === "edit" && (!group || !item)) return "";
    const type = item?.type ?? "application";
    const icon = item?.icon ?? "";
    const groupsOptions = this.config.groups.map(
      (entry) => `<option value="${esc(entry.id)}" ${entry.id === modal.groupId ? "selected" : ""}>${esc(entry.name)}${entry.visible ? "" : "\uFF08\u5DF2\u9690\u85CF\uFF09"}</option>`
    ).join("");
    const typeOptions = ITEM_TYPES.map(
      (entry) => `<option value="${entry}" ${entry === type ? "selected" : ""}>${ITEM_TYPE_LABELS[entry]}</option>`
    ).join("");
    const isImage = /^(data:|https?:|asset:|blob:)/i.test(icon);
    const iconText = icon && !isImage && !icon.startsWith("builtin:") ? icon : "";
    const body = `
      <div class="field-row">
        <label class="field">
          <span>\u6240\u5C5E\u5DE5\u4F5C\u533A</span>
          <select name="groupId">${groupsOptions}</select>
        </label>
        <label class="field">
          <span>\u5165\u53E3\u7C7B\u578B</span>
          <select name="type">${typeOptions}</select>
        </label>
      </div>
      <label class="field">
        <span>\u663E\u793A\u540D\u79F0</span>
        <input name="name" type="text" maxlength="120" value="${esc(item?.name ?? "")}" placeholder="\u7559\u7A7A\u5219\u6309\u76EE\u6807\u81EA\u52A8\u547D\u540D" />
      </label>
      <label class="field">
        <span>\u76EE\u6807\uFF08\u7A0B\u5E8F / \u6587\u4EF6\u5939 / \u6587\u4EF6 / \u7F51\u9875 / \u547D\u4EE4\uFF09</span>
        <input name="target" type="text" required value="${esc(item?.target ?? "")}" placeholder="${esc(TARGET_PLACEHOLDERS[type])}" data-target-input />
      </label>
      <div class="field-row">
        <label class="field">
          <span>\u542F\u52A8\u53C2\u6570\uFF08\u4EC5\u5E94\u7528 / \u547D\u4EE4\uFF09</span>
          <input name="args" type="text" value="${esc(item?.args ?? "")}" placeholder='\u4F8B\u5982 "E:\\Code\\Project"' />
        </label>
        <label class="field">
          <span>\u9ED8\u8BA4\u5DE5\u4F5C\u76EE\u5F55</span>
          <input name="workingDir" type="text" value="${esc(item?.workingDir ?? "")}" placeholder="\u53EF\u9009\uFF0C\u4F8B\u5982 E:\\Code\\Project" />
        </label>
      </div>
      <div class="field">
        <span>\u56FE\u6807</span>
        <div class="icon-editor">
          <span class="icon-preview" data-icon-preview>${iconHtml(icon || "", type)}</span>
          <div class="icon-controls">
            <input name="iconText" type="text" maxlength="32" value="${esc(iconText)}" placeholder="\u8868\u60C5/\u7B26\u53F7\uFF0C\u5982 \u{1F3AE} \u6216 \u2726" data-icon-text />
            <div class="icon-buttons">
              <button type="button" class="btn small" data-action="pick-icon-file">\u9009\u62E9\u56FE\u7247</button>
              <button type="button" class="btn small" data-action="extract-icon">\u63D0\u53D6\u7CFB\u7EDF\u56FE\u6807</button>
              <button type="button" class="btn small" data-action="reset-icon">\u81EA\u52A8</button>
            </div>
            <input type="file" accept="image/*" class="visually-hidden" data-action="icon-file" />
            <input type="hidden" name="icon" value="${esc(icon)}" data-icon-value />
          </div>
        </div>
      </div>
      <p class="field-hint">\u5E94\u7528\u5DF2\u8FD0\u884C\u65F6\u4F1A\u4F18\u5148\u6062\u590D\u6700\u8FD1\u4F7F\u7528\u7684\u7A97\u53E3\uFF1B\u56FE\u6807\u4F1A\u6309\u9700\u4ECE Windows \u63D0\u53D6\u5E76\u4FDD\u5B58\u5728\u914D\u7F6E\u4E2D\u3002</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">\u53D6\u6D88</button>
      <button type="submit" class="btn primary">${modal.mode === "new" ? "\u6DFB\u52A0\u5FEB\u6377\u5165\u53E3" : "\u4FDD\u5B58\u4FEE\u6539"}</button>
    `;
    return this.modalShell(
      modal.mode === "new" ? `\u6DFB\u52A0\u5FEB\u6377\u5165\u53E3 \xB7 ${group?.name ?? ""}` : "\u7F16\u8F91\u5FEB\u6377\u5165\u53E3",
      body,
      footer
    );
  }
  renderSettingsModal() {
    const s = this.config.settings;
    const body = `
      <div class="field-row">
        <label class="field">
          <span>\u9ED8\u8BA4\u6BCF\u884C\u5165\u53E3\u6570</span>
          <input name="columns" type="number" min="1" max="12" step="1" value="${s.columns}" />
        </label>
        <label class="field">
          <span>\u56FE\u6807\u5927\u5C0F px</span>
          <input name="iconSize" type="number" min="24" max="96" step="1" value="${s.iconSize}" />
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>\u56FE\u6807\u95F4\u8DDD px</span>
          <input name="iconGap" type="number" min="4" max="48" step="1" value="${s.iconGap}" />
        </label>
        <label class="field">
          <span>\u5DE5\u4F5C\u533A\u95F4\u8DDD px</span>
          <input name="groupGap" type="number" min="8" max="96" step="1" value="${s.groupGap}" />
        </label>
      </div>
      <label class="field">
        <span>\u5361\u7247\u900F\u660E\u5EA6 <output data-opacity-output>${Math.round(s.cardOpacity * 100)}%</output></span>
        <input name="cardOpacity" type="range" min="0.2" max="1" step="0.05" value="${s.cardOpacity}" data-opacity-input />
      </label>
      <div class="field-row">
        <label class="field">
          <span>\u684C\u9762\u663E\u793A\u4F4D\u7F6E</span>
          <select name="anchor">
            <option value="left" ${s.anchor === "left" ? "selected" : ""}>\u5DE6\u4FA7\uFF08\u65F6\u95F4\u4E0B\u65B9\uFF09</option>
            <option value="right" ${s.anchor === "right" ? "selected" : ""}>\u53F3\u4FA7</option>
          </select>
        </label>
        <label class="field">
          <span>\u6C34\u5E73\u504F\u79FB px</span>
          <input name="offsetX" type="number" step="1" min="-2400" max="2400" value="${s.offsetX}" />
        </label>
        <label class="field">
          <span>\u5782\u76F4\u504F\u79FB px</span>
          <input name="offsetY" type="number" step="1" min="-2400" max="2400" value="${s.offsetY}" />
        </label>
      </div>
      <div class="check-row">
        <label class="check-field"><input name="showTitles" type="checkbox" ${s.showTitles ? "checked" : ""} /><span>\u663E\u793A\u5DE5\u4F5C\u533A\u6807\u9898</span></label>
        <label class="check-field"><input name="showDividers" type="checkbox" ${s.showDividers ? "checked" : ""} /><span>\u663E\u793A\u6807\u9898\u5206\u9694\u7EBF</span></label>
      </div>
      <p class="field-hint">\u9ED8\u8BA4\u5E03\u5C40\u4E3A\u5DE6\u4FA7\u65F6\u95F4\u4E0B\u65B9\uFF1B\u5165\u53E3\u4F1A\u81EA\u52A8\u6362\u884C\uFF0C\u5E76\u9650\u5236\u5728 Dock \u4E0A\u65B9\u7684\u53EF\u7528\u533A\u57DF\u5185\u3002</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">\u53D6\u6D88</button>
      <button type="submit" class="btn primary">\u4FDD\u5B58\u5E03\u5C40\u8BBE\u7F6E</button>
    `;
    return this.modalShell("\u5DE5\u4F5C\u533A\u5E03\u5C40\u8BBE\u7F6E", body, footer);
  }
  renderImportModal() {
    const body = `
      <p class="field-hint">\u7C98\u8D34 Aevora \u5DE5\u4F5C\u533A JSON\uFF0C\u6216\u4ECE\u6587\u4EF6\u8BFB\u53D6\u3002\u5BFC\u5165\u53EA\u4F1A\u66FF\u6362\u5FEB\u6377\u5165\u53E3\u914D\u7F6E\uFF0C\u4E0D\u4F1A\u89E6\u78B0\u4EFB\u4F55\u539F\u59CB\u6587\u4EF6\u6216\u8F6F\u4EF6\u3002</p>
      <label class="field">
        <span>\u9009\u62E9 JSON \u6587\u4EF6</span>
        <input type="file" accept=".json,application/json" data-action="import-file" />
      </label>
      <label class="field">
        <span>\u914D\u7F6E\u5185\u5BB9</span>
        <textarea name="importText" rows="10" placeholder='{"version":1,"settings":{...},"groups":[...]}'></textarea>
      </label>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">\u53D6\u6D88</button>
      <button type="submit" class="btn primary">\u5BFC\u5165\u914D\u7F6E</button>
    `;
    return this.modalShell("\u5BFC\u5165\u5DE5\u4F5C\u533A\u914D\u7F6E", body, footer, true);
  }
  renderExportModal() {
    const json = JSON.stringify(this.config, null, 2);
    const body = `
      <p class="field-hint">\u590D\u5236\u6216\u4E0B\u8F7D\u4EE5\u4E0B JSON \u4F5C\u4E3A\u5907\u4EFD\uFF1B\u5728\u53E6\u4E00\u53F0\u8BBE\u5907\u6216\u91CD\u88C5\u540E\u53EF\u901A\u8FC7\u300C\u5BFC\u5165\u914D\u7F6E\u300D\u6062\u590D\u3002</p>
      <label class="field">
        <span>\u5DE5\u4F5C\u533A\u914D\u7F6E JSON</span>
        <textarea name="exportText" rows="12" readonly>${esc(json)}</textarea>
      </label>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">\u5173\u95ED</button>
      <button type="button" class="btn" data-action="export-copy">\u590D\u5236 JSON</button>
      <button type="button" class="btn primary" data-action="export-download">\u4E0B\u8F7D JSON</button>
    `;
    return this.modalShell("\u5BFC\u51FA\u5DE5\u4F5C\u533A\u914D\u7F6E", body, footer, true);
  }
  renderMoveModal(modal) {
    const source = this.config.groups.find((group) => group.id === modal.fromGroupId);
    const item = source?.items.find((entry) => entry.id === modal.itemId);
    if (!source || !item) return "";
    const options = this.config.groups.filter((group) => group.id !== modal.fromGroupId).map((group) => `<option value="${esc(group.id)}">${esc(group.name)}${group.visible ? "" : "\uFF08\u5DF2\u9690\u85CF\uFF09"}</option>`).join("");
    const body = `
      <p class="field-hint">\u5C06\u5FEB\u6377\u5165\u53E3\u300C${esc(item.name)}\u300D\u79FB\u52A8\u5230\uFF1A</p>
      <label class="field">
        <span>\u76EE\u6807\u5DE5\u4F5C\u533A</span>
        <select name="targetGroupId">${options}</select>
      </label>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">\u53D6\u6D88</button>
      <button type="submit" class="btn primary">\u79FB\u52A8</button>
    `;
    return this.modalShell("\u79FB\u52A8\u81F3\u5176\u4ED6\u5DE5\u4F5C\u533A", body, footer);
  }
  renderConfirmModal(modal) {
    const body = `
      <p class="confirm-message">${esc(modal.message)}</p>
      <p class="field-hint">\u6B64\u64CD\u4F5C\u53EA\u4FEE\u6539\u5DE5\u4F5C\u533A\u914D\u7F6E\uFF0C\u4E0D\u4F1A\u5220\u9664\u4EFB\u4F55\u539F\u59CB\u6587\u4EF6\u6216\u8F6F\u4EF6\u3002</p>
      <p class="form-error" role="alert"></p>
    `;
    const footer = `
      <button type="button" class="btn" data-action="modal-close">\u53D6\u6D88</button>
      <button type="submit" class="btn danger">${esc(modal.confirmLabel)}</button>
    `;
    return this.modalShell(modal.title, body, footer);
  }
  // ---------------------------------------------------------------------------
  // Layout & positioning
  // ---------------------------------------------------------------------------
  async measureAndPosition() {
    const sequence = ++this.layoutSequence;
    const shell = this.root.querySelector(".workspace-shell");
    if (!shell) return;
    const screen = this.platform.getScreen();
    const zoom = this.layout?.zoom || screen.zoom || 1;
    const settings = this.config.settings;
    const bottomLimit = screen.availTop + screen.availHeight - BOTTOM_RESERVE_PX;
    const topBase = screen.height * 0.295 + settings.offsetY * zoom;
    const maxTop = Math.max(screen.availTop + 8, bottomLimit - 150);
    const topCss = Math.round(Math.min(Math.max(screen.availTop + 8, topBase), maxTop));
    const availableCss = Math.max(140, bottomLimit - topCss);
    shell.style.maxHeight = `${availableCss / zoom}px`;
    const rect = shell.getBoundingClientRect();
    const contentWidth = Math.max(1, rect.width);
    const contentHeight = Math.min(Math.max(1, rect.height), availableCss);
    const modalActive = this.modal !== null;
    const minModalWidth = Math.min(MODAL_MIN_WIDTH, Math.max(contentWidth, screen.availWidth - 16));
    const minModalHeight = Math.min(MODAL_MIN_HEIGHT, availableCss);
    const windowWidth = Math.min(
      screen.availWidth - 8,
      Math.max(contentWidth, modalActive ? minModalWidth : 0)
    );
    const windowHeight = Math.min(
      availableCss,
      Math.max(contentHeight, modalActive ? minModalHeight : 0)
    );
    const anchorInset = screen.width * 0.06 + settings.offsetX * zoom;
    const rawLeft = settings.anchor === "right" ? screen.availLeft + screen.availWidth - anchorInset - contentWidth : screen.availLeft + anchorInset;
    const leftCss = Math.min(
      Math.max(screen.availLeft + 4, rawLeft),
      Math.max(screen.availLeft + 4, screen.availLeft + screen.availWidth - windowWidth - 4)
    );
    const dpr = screen.dpr || window.devicePixelRatio || 1;
    const left = Math.round(leftCss * dpr);
    const top = Math.round(topCss * dpr);
    const rectPayload = {
      left,
      top,
      right: left + Math.ceil(windowWidth * dpr),
      bottom: top + Math.ceil(windowHeight * dpr)
    };
    if (sequence !== this.layoutSequence) return;
    try {
      await this.platform.setWindowRect(rectPayload);
    } catch (error) {
      console.warn("failed to position workspace widget", error);
    }
  }
  async relayout() {
    this.render();
    await this.settle();
  }
  bindWindowEvents() {
    const onResize = debounceFrame(() => {
      void this.relayout();
    });
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    this.unlistenWindow.push(() => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    });
  }
  // ---------------------------------------------------------------------------
  // Focus & editing mode
  // ---------------------------------------------------------------------------
  async ensureInteractive(active) {
    try {
      await this.platform.setEditing(active);
      if (active) await this.platform.requestFocus();
    } catch (error) {
      console.warn("focus switch failed", error);
    }
  }
  async enterEditMode() {
    if (this.editing) return;
    this.editing = true;
    this.contextMenu = null;
    await this.ensureInteractive(true);
    this.render();
    await this.settle();
  }
  async exitEditMode() {
    if (this.modal) this.modal = null;
    this.contextMenu = null;
    this.editing = false;
    await this.ensureInteractive(false);
    this.render();
    await this.settle();
  }
  async openModal(modal) {
    if (!this.editing) await this.ensureInteractive(true);
    this.contextMenu = null;
    this.modal = modal;
    this.render();
    await this.settle();
    const firstInput = this.root.querySelector(
      ".workspace-modal input:not([type=hidden]):not([type=file]), .workspace-modal textarea, .workspace-modal select"
    );
    firstInput?.focus();
  }
  async closeModal() {
    this.modal = null;
    this.contextMenu = null;
    this.render();
    await this.settle();
    if (!this.editing) await this.ensureInteractive(false);
  }
  openContextMenu(context) {
    if (this.modal) return;
    this.contextMenu = context;
    this.render();
  }
  positionContextMenu() {
    const menu = this.root.querySelector(".context-menu");
    if (!menu) return;
    const viewWidth = window.innerWidth || 460;
    const viewHeight = window.innerHeight || 620;
    menu.style.maxHeight = `${Math.max(120, viewHeight - 8)}px`;
    const rect = menu.getBoundingClientRect();
    const left = Math.max(4, Math.min(rect.left, viewWidth - rect.width - 4));
    const top = Math.max(4, Math.min(rect.top, viewHeight - rect.height - 4));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }
  // ---------------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------------
  bindRootEvents() {
    const onClick = (event) => {
      void this.onClick(event);
    };
    const onContextMenu = (event) => this.onContextMenu(event);
    const onSubmit = (event) => {
      void this.onSubmit(event);
    };
    const onChange = (event) => {
      void this.onChange(event);
    };
    const onInput = (event) => this.onInput(event);
    const onKeyDown = (event) => this.onKeyDown(event);
    const onDragStart = (event) => this.onInternalDragStart(event);
    const onDragOver = (event) => this.onInternalDragOver(event);
    const onDrop = (event) => this.onInternalDrop(event);
    const onDragEnd = () => this.clearInternalDrag();
    this.root.addEventListener("click", onClick);
    this.root.addEventListener("contextmenu", onContextMenu);
    this.root.addEventListener("submit", onSubmit);
    this.root.addEventListener("change", onChange);
    this.root.addEventListener("input", onInput);
    this.root.addEventListener("keydown", onKeyDown);
    this.root.addEventListener("dragstart", onDragStart);
    this.root.addEventListener("dragover", onDragOver);
    this.root.addEventListener("drop", onDrop);
    this.root.addEventListener("dragend", onDragEnd);
    this.disposers.push(() => {
      this.root.removeEventListener("click", onClick);
      this.root.removeEventListener("contextmenu", onContextMenu);
      this.root.removeEventListener("submit", onSubmit);
      this.root.removeEventListener("change", onChange);
      this.root.removeEventListener("input", onInput);
      this.root.removeEventListener("keydown", onKeyDown);
      this.root.removeEventListener("dragstart", onDragStart);
      this.root.removeEventListener("dragover", onDragOver);
      this.root.removeEventListener("drop", onDrop);
      this.root.removeEventListener("dragend", onDragEnd);
    });
  }
  onKeyDown(event) {
    if (event.key !== "Escape") return;
    if (this.contextMenu) {
      event.preventDefault();
      this.contextMenu = null;
      this.render();
      return;
    }
    if (this.modal) {
      event.preventDefault();
      void this.closeModal();
    }
  }
  onContextMenu(event) {
    event.preventDefault();
    if (this.modal) return;
    const target = event.target;
    const itemEl = target.closest(".item-wrap");
    if (itemEl?.dataset.itemId && itemEl.dataset.groupId) {
      this.openContextMenu({
        kind: "item",
        x: event.clientX,
        y: event.clientY,
        groupId: itemEl.dataset.groupId,
        itemId: itemEl.dataset.itemId
      });
      return;
    }
    const groupEl = target.closest(".workspace-group");
    if (groupEl?.dataset.groupId) {
      this.openContextMenu({
        kind: "group",
        x: event.clientX,
        y: event.clientY,
        groupId: groupEl.dataset.groupId
      });
      return;
    }
    this.openContextMenu({ kind: "root", x: event.clientX, y: event.clientY });
  }
  async onClick(event) {
    const target = event.target;
    const backdrop = target.closest("[data-modal-backdrop]");
    if (backdrop && target === backdrop) {
      await this.closeModal();
      return;
    }
    const actionEl = target.closest("[data-action]");
    if (actionEl && !actionEl.hasAttribute("disabled")) {
      const action = actionEl.dataset.action;
      if (action === "icon-file" || action === "import-file") return;
      event.preventDefault();
      event.stopPropagation();
      await this.handleAction(action, actionEl, event);
      return;
    }
    if (this.contextMenu) {
      const insideMenu = target.closest(".context-menu");
      if (!insideMenu) {
        this.contextMenu = null;
        this.render();
        return;
      }
    }
    const itemEl = target.closest(".item-wrap");
    if (itemEl && !this.modal) {
      const groupId = itemEl.dataset.groupId;
      const itemId = itemEl.dataset.itemId;
      if (this.editing) {
        await this.openModal({ type: "item", mode: "edit", groupId, itemId });
      } else {
        const item = this.config.groups.find((group) => group.id === groupId)?.items.find((entry) => entry.id === itemId);
        if (item) await this.launchItem(item, itemEl);
      }
    }
  }
  async launchItem(item, itemEl) {
    const button = itemEl?.querySelector(".workspace-item");
    if (button) {
      button.classList.add("is-busy");
      window.setTimeout(() => button.classList.remove("is-busy"), 550);
    }
    try {
      await this.platform.openEntry(item);
    } catch (error) {
      console.error("failed to open workspace item", error);
      this.showToast(`\u65E0\u6CD5\u6253\u5F00\u300C${item.name}\u300D\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  async handleAction(action, element, _event) {
    const groupId = element.dataset.groupId || this.contextMenuGroupId();
    const itemId = element.dataset.itemId || this.contextMenuItemId();
    switch (action) {
      case "enter-edit":
        this.contextMenu = null;
        await this.enterEditMode();
        break;
      case "exit-edit":
        this.contextMenu = null;
        await this.exitEditMode();
        break;
      case "new-group":
        await this.openModal({ type: "group", mode: "new" });
        break;
      case "edit-group":
        if (groupId) {
          this.contextMenu = null;
          await this.openModal({ type: "group", mode: "edit", groupId });
        }
        break;
      case "delete-group":
        if (groupId) {
          this.contextMenu = null;
          const group = this.config.groups.find((entry) => entry.id === groupId);
          if (group) {
            await this.openModal({
              type: "confirm",
              title: "\u5220\u9664\u5DE5\u4F5C\u533A",
              message: `\u786E\u5B9A\u5220\u9664\u5DE5\u4F5C\u533A\u300C${group.name}\u300D\u53CA\u5176 ${group.items.length} \u4E2A\u5FEB\u6377\u5165\u53E3\u914D\u7F6E\u5417\uFF1F`,
              confirmLabel: "\u5220\u9664\u5DE5\u4F5C\u533A",
              onConfirm: () => {
                this.applyConfig(removeGroup(this.config, groupId));
                this.showToast(`\u5DF2\u5220\u9664\u5DE5\u4F5C\u533A\u300C${group.name}\u300D\uFF0C\u539F\u59CB\u6587\u4EF6\u672A\u53D7\u5F71\u54CD`);
              }
            });
          }
        }
        break;
      case "toggle-group":
        if (groupId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          if (group) {
            this.contextMenu = null;
            this.applyConfig(updateGroup(this.config, groupId, { visible: !group.visible }));
            await this.relayout();
            this.showToast(group.visible ? `\u5DF2\u9690\u85CF\u5DE5\u4F5C\u533A\u300C${group.name}\u300D` : `\u5DF2\u663E\u793A\u5DE5\u4F5C\u533A\u300C${group.name}\u300D`);
          }
        }
        break;
      case "move-group-up":
        if (groupId) {
          this.contextMenu = null;
          this.applyConfig(moveGroup(this.config, groupId, -1));
          await this.relayout();
        }
        break;
      case "move-group-down":
        if (groupId) {
          this.contextMenu = null;
          this.applyConfig(moveGroup(this.config, groupId, 1));
          await this.relayout();
        }
        break;
      case "new-item":
        if (groupId) {
          this.contextMenu = null;
          await this.openModal({ type: "item", mode: "new", groupId });
        }
        break;
      case "edit-item":
        if (groupId && itemId) {
          this.contextMenu = null;
          await this.openModal({ type: "item", mode: "edit", groupId, itemId });
        }
        break;
      case "open-item":
        if (groupId && itemId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          const item = group?.items.find((entry) => entry.id === itemId);
          this.contextMenu = null;
          this.render();
          if (item) await this.launchItem(item);
        }
        break;
      case "open-location":
        if (groupId && itemId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          const item = group?.items.find((entry) => entry.id === itemId);
          this.contextMenu = null;
          this.render();
          if (item) {
            try {
              await this.platform.openLocation(item.target);
            } catch (error) {
              this.showToast(`\u65E0\u6CD5\u6253\u5F00\u6240\u5728\u4F4D\u7F6E\uFF1A${error instanceof Error ? error.message : String(error)}`);
            }
          }
        }
        break;
      case "delete-item":
        if (groupId && itemId) {
          const group = this.config.groups.find((entry) => entry.id === groupId);
          const item = group?.items.find((entry) => entry.id === itemId);
          if (item) {
            this.applyConfig(removeItem(this.config, groupId, itemId));
            this.contextMenu = null;
            await this.relayout();
            this.showToast(`\u5DF2\u79FB\u9664\u300C${item.name}\u300D\u7684\u5FEB\u6377\u5165\u53E3\uFF0C\u539F\u59CB\u6587\u4EF6\u672A\u5220\u9664`);
          }
        }
        break;
      case "move-item-open":
        if (groupId && itemId) {
          this.contextMenu = null;
          await this.openModal({ type: "move", fromGroupId: groupId, itemId });
        }
        break;
      case "settings":
        this.contextMenu = null;
        await this.openModal({ type: "settings" });
        break;
      case "import":
        this.contextMenu = null;
        await this.openModal({ type: "import" });
        break;
      case "export":
        this.contextMenu = null;
        await this.openModal({ type: "export" });
        break;
      case "reset":
        this.contextMenu = null;
        await this.openModal({
          type: "confirm",
          title: "\u6062\u590D\u9ED8\u8BA4\u5E03\u5C40",
          message: "\u786E\u5B9A\u5C06\u5DE5\u4F5C\u533A\u5E03\u5C40\u3001\u9ED8\u8BA4\u5DE5\u4F5C\u533A\u548C\u5916\u89C2\u8BBE\u7F6E\u6062\u590D\u4E3A\u9ED8\u8BA4\u503C\u5417\uFF1F\u5F53\u524D\u914D\u7F6E\u4F1A\u5148\u5907\u4EFD\u5230 workspace.json.bak\u3002",
          confirmLabel: "\u6062\u590D\u9ED8\u8BA4\u5E03\u5C40",
          onConfirm: async () => {
            await this.platform.writeBackup(JSON.stringify(this.config, null, 2) + "\n");
            this.applyConfig(cloneConfig(this.defaults));
            this.showToast("\u5DF2\u6062\u590D\u9ED8\u8BA4\u5DE5\u4F5C\u533A\u5E03\u5C40");
          }
        });
        break;
      case "modal-close":
        await this.closeModal();
        break;
      case "confirm-yes":
        break;
      case "export-copy":
        await this.copyExport();
        break;
      case "export-download":
        this.downloadExport();
        break;
      case "pick-icon-file":
        this.root.querySelector('input[data-action="icon-file"]')?.click();
        break;
      case "extract-icon":
        await this.extractIconIntoModal();
        break;
      case "reset-icon":
        this.setModalIconValue("");
        break;
      default:
        break;
    }
  }
  contextMenuGroupId() {
    if (!this.contextMenu) return void 0;
    return "groupId" in this.contextMenu ? this.contextMenu.groupId : void 0;
  }
  contextMenuItemId() {
    if (!this.contextMenu) return void 0;
    return this.contextMenu.kind === "item" ? this.contextMenu.itemId : void 0;
  }
  async onSubmit(event) {
    const form = event.target;
    if (!form || form.id !== "workspace-modal-form") return;
    event.preventDefault();
    if (!this.modal) return;
    const modal = this.modal;
    const errorEl = form.querySelector(".form-error");
    const data = new FormData(form);
    const str = (name) => String(data.get(name) ?? "");
    const numOrEmpty = (name) => {
      const value = str(name).trim();
      if (!value) return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };
    try {
      if (modal.type === "group") {
        const name = str("name").trim();
        if (!name) throw new Error("\u8BF7\u8F93\u5165\u5DE5\u4F5C\u533A\u540D\u79F0");
        const icon = str("icon").trim() || DEFAULT_GROUP_ICON;
        const columns = numOrEmpty("columns");
        const gap = numOrEmpty("gap");
        const visible = data.get("visible") !== null;
        if (modal.mode === "new") {
          const created = addGroup(this.config, {
            name,
            icon,
            columns: columns ?? void 0,
            gap: gap ?? void 0
          });
          let next = updateGroup(created.config, created.group.id, { visible });
          this.applyConfig(next);
          this.modal = null;
          this.render();
          await this.settle();
          if (!this.editing) await this.enterEditMode();
          this.showToast(`\u5DF2\u521B\u5EFA\u300C${name}\u300D\u5DE5\u4F5C\u533A`);
        } else if (modal.groupId) {
          this.applyConfig(
            updateGroup(this.config, modal.groupId, {
              name,
              icon,
              visible,
              columns,
              gap
            })
          );
          this.modal = null;
          this.render();
          await this.settle();
          this.showToast(`\u5DF2\u4FDD\u5B58\u300C${name}\u300D`);
        }
        return;
      }
      if (modal.type === "item") {
        const target = str("target").trim();
        if (!target) throw new Error("\u8BF7\u8F93\u5165\u76EE\u6807\u8DEF\u5F84\u3001\u5730\u5740\u6216\u547D\u4EE4");
        const type = str("type");
        if (!ITEM_TYPES.includes(type)) throw new Error("\u5165\u53E3\u7C7B\u578B\u65E0\u6548");
        if (type === "url" && /^https?:\/\//i.test(target) && !isValidUrl(target)) {
          throw new Error("\u7F51\u9875\u94FE\u63A5\u683C\u5F0F\u65E0\u6548");
        }
        const selectedGroupId = str("groupId") || modal.groupId;
        if (!this.config.groups.some((group) => group.id === selectedGroupId)) {
          throw new Error("\u76EE\u6807\u5DE5\u4F5C\u533A\u4E0D\u5B58\u5728");
        }
        let icon = str("icon").trim();
        const iconText = str("iconText").trim();
        if (iconText) icon = iconText;
        const draft = {
          name: str("name").trim() || void 0,
          type,
          target,
          args: str("args").trim(),
          workingDir: str("workingDir").trim(),
          icon
        };
        if (!draft.icon) {
          const temp = createItemFromTarget(target, {
            name: draft.name,
            type,
            icon: ""
          });
          if (type !== "url" && type !== "command") {
            try {
              const extracted = await this.platform.extractIcon({ ...temp, icon: "" });
              if (extracted) draft.icon = extracted;
            } catch {
            }
          }
          if (!draft.icon) {
            draft.icon = defaultIconFor({
              type,
              name: draft.name || temp.name,
              target
            });
          }
        }
        if (modal.mode === "new") {
          const added = addItem(this.config, selectedGroupId, draft);
          this.applyConfig(added.config);
          this.modal = null;
          this.render();
          await this.settle();
          const group = this.config.groups.find((entry) => entry.id === selectedGroupId);
          this.showToast(`\u5DF2\u6DFB\u52A0\u300C${added.item.name}\u300D\u5230\u300C${group?.name ?? "\u5DE5\u4F5C\u533A"}\u300D`);
        } else if (modal.itemId) {
          if (selectedGroupId !== modal.groupId) {
            const moved = moveItem(this.config, modal.groupId, modal.itemId, selectedGroupId, 1e9);
            this.applyConfig(updateItem(moved, selectedGroupId, modal.itemId, draft));
          } else {
            this.applyConfig(updateItem(this.config, modal.groupId, modal.itemId, draft));
          }
          this.modal = null;
          this.render();
          await this.settle();
          this.showToast("\u5DF2\u4FDD\u5B58\u5FEB\u6377\u5165\u53E3");
        }
        return;
      }
      if (modal.type === "settings") {
        const next = {
          columns: Number(str("columns")),
          iconSize: Number(str("iconSize")),
          iconGap: Number(str("iconGap")),
          groupGap: Number(str("groupGap")),
          cardOpacity: Number(str("cardOpacity")),
          anchor: str("anchor") === "right" ? "right" : "left",
          offsetX: Number(str("offsetX")),
          offsetY: Number(str("offsetY")),
          showTitles: data.get("showTitles") !== null,
          showDividers: data.get("showDividers") !== null
        };
        this.applyConfig(updateSettings(this.config, next));
        this.modal = null;
        this.render();
        await this.settle();
        this.showToast("\u5DF2\u4FDD\u5B58\u5E03\u5C40\u8BBE\u7F6E");
        return;
      }
      if (modal.type === "import") {
        const text = str("importText").trim();
        if (!text) throw new Error("\u8BF7\u7C98\u8D34\u6216\u9009\u62E9\u8981\u5BFC\u5165\u7684 JSON \u914D\u7F6E");
        const parsed = parseConfigJson(text, this.defaults);
        if (!parsed.ok) throw new Error(parsed.error || "\u914D\u7F6E\u5185\u5BB9\u65E0\u6548");
        await this.platform.writeBackup(JSON.stringify(this.config, null, 2) + "\n");
        this.applyConfig(parsed.config);
        this.modal = null;
        this.render();
        await this.settle();
        const summary = configSummary(this.config);
        this.showToast(`\u5DF2\u5BFC\u5165\u914D\u7F6E\uFF1A${summary.groups} \u4E2A\u5DE5\u4F5C\u533A / ${summary.items} \u4E2A\u5FEB\u6377\u5165\u53E3`);
        return;
      }
      if (modal.type === "move") {
        const targetGroupId = str("targetGroupId");
        if (!targetGroupId || targetGroupId === modal.fromGroupId) {
          throw new Error("\u8BF7\u9009\u62E9\u5176\u4ED6\u5DE5\u4F5C\u533A");
        }
        const source = this.config.groups.find((group) => group.id === modal.fromGroupId);
        const item = source?.items.find((entry) => entry.id === modal.itemId);
        if (!source || !item) throw new Error("\u5FEB\u6377\u5165\u53E3\u4E0D\u5B58\u5728");
        const target = this.config.groups.find((group) => group.id === targetGroupId);
        this.applyConfig(moveItem(this.config, modal.fromGroupId, modal.itemId, targetGroupId, 1e9));
        this.modal = null;
        this.render();
        await this.settle();
        this.showToast(`\u5DF2\u5C06\u300C${item.name}\u300D\u79FB\u52A8\u5230\u300C${target?.name ?? "\u5DE5\u4F5C\u533A"}\u300D`);
        return;
      }
      if (modal.type === "confirm") {
        const callback = modal.onConfirm;
        this.modal = null;
        await callback();
        this.render();
        await this.settle();
        return;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (errorEl) errorEl.textContent = message;
      else console.warn(message);
    }
  }
  // ---------------------------------------------------------------------------
  // Modal input helpers (icons, imports, opacity)
  // ---------------------------------------------------------------------------
  setModalIconValue(icon) {
    const modal = this.root.querySelector(".workspace-modal");
    if (!modal) return;
    const hidden = modal.querySelector("[data-icon-value]");
    if (hidden) hidden.value = icon;
    const textInput = modal.querySelector("[data-icon-text]");
    if (textInput) textInput.value = "";
    const preview = modal.querySelector("[data-icon-preview]");
    const typeSelect = modal.querySelector('select[name="type"]');
    const type = typeSelect?.value || "application";
    if (preview) preview.innerHTML = iconHtml(icon, type);
  }
  async extractIconIntoModal() {
    const modal = this.root.querySelector(".workspace-modal");
    if (!modal) return;
    const get = (name) => modal.querySelector(`[name="${name}"]`)?.value?.trim() || "";
    const target = get("target");
    const errorEl = modal.querySelector(".form-error");
    if (!target) {
      if (errorEl) errorEl.textContent = "\u8BF7\u5148\u586B\u5199\u76EE\u6807\u8DEF\u5F84\u6216\u5730\u5740";
      return;
    }
    const type = get("type") || inferItemType(target);
    const temp = createItemFromTarget(target, { name: get("name") || void 0, type, icon: "" });
    const button = modal.querySelector('[data-action="extract-icon"]');
    if (button) button.disabled = true;
    try {
      const icon = await this.platform.extractIcon({ ...temp, icon: "" });
      if (icon) {
        const hidden = modal.querySelector("[data-icon-value]");
        if (hidden) hidden.value = icon;
        const text = modal.querySelector("[data-icon-text]");
        if (text) text.value = "";
        const preview = modal.querySelector("[data-icon-preview]");
        if (preview) preview.innerHTML = iconHtml(icon, type);
        if (errorEl) errorEl.textContent = "";
        this.showToast("\u5DF2\u63D0\u53D6\u5E76\u7F13\u5B58\u7CFB\u7EDF\u56FE\u6807");
      } else if (errorEl) {
        errorEl.textContent = "\u672A\u627E\u5230\u53EF\u7528\u56FE\u6807\uFF0C\u53EF\u624B\u52A8\u8F93\u5165\u8868\u60C5\u6216\u9009\u62E9\u56FE\u7247";
      }
    } finally {
      if (button) button.disabled = false;
    }
  }
  async onChange(event) {
    const target = event.target;
    if (target.matches('input[data-action="icon-file"]')) {
      const file = target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readImageAsIcon(file);
        const modal = this.root.querySelector(".workspace-modal");
        const type = modal?.querySelector('select[name="type"]')?.value || "application";
        const hidden = modal?.querySelector("[data-icon-value]");
        if (hidden) hidden.value = dataUrl;
        const text = modal?.querySelector("[data-icon-text]");
        if (text) text.value = "";
        const preview = modal?.querySelector("[data-icon-preview]");
        if (preview) preview.innerHTML = iconHtml(dataUrl, type);
      } catch (error) {
        const errorEl = this.root.querySelector(".workspace-modal .form-error");
        if (errorEl) errorEl.textContent = `\u56FE\u7247\u8BFB\u53D6\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`;
      }
      target.value = "";
      return;
    }
    if (target.matches('input[data-action="import-file"]')) {
      const file = target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const textarea = this.root.querySelector('textarea[name="importText"]');
        if (textarea) textarea.value = text;
      } catch (error) {
        const errorEl = this.root.querySelector(".workspace-modal .form-error");
        if (errorEl) errorEl.textContent = `\u6587\u4EF6\u8BFB\u53D6\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`;
      }
      return;
    }
    if (target.matches('select[name="type"]')) {
      const modal = this.root.querySelector(".workspace-modal");
      const type = target.value;
      const targetInput = modal?.querySelector("[data-target-input]");
      if (targetInput) targetInput.placeholder = TARGET_PLACEHOLDERS[type] || "";
      const hidden = modal?.querySelector("[data-icon-value]");
      const preview = modal?.querySelector("[data-icon-preview]");
      if (hidden && preview && isExtractableIcon(hidden.value)) {
        preview.innerHTML = iconHtml(hidden.value, type);
      }
    }
  }
  onInput(event) {
    const target = event.target;
    const modal = this.root.querySelector(".workspace-modal");
    if (!modal) return;
    if (target.matches("[data-icon-text]")) {
      const hidden = modal.querySelector("[data-icon-value]");
      if (hidden) hidden.value = target.value.trim();
      const preview = modal.querySelector("[data-icon-preview]");
      const type = modal.querySelector('select[name="type"]')?.value || "application";
      if (preview) preview.innerHTML = iconHtml(target.value.trim(), type);
    } else if (target.matches("[data-opacity-input]")) {
      const output = modal.querySelector("[data-opacity-output]");
      if (output) output.textContent = `${Math.round(Number(target.value) * 100)}%`;
    }
  }
  // ---------------------------------------------------------------------------
  // Export helpers
  // ---------------------------------------------------------------------------
  async copyExport() {
    const textarea = this.root.querySelector('textarea[name="exportText"]');
    const errorEl = this.root.querySelector(".workspace-modal .form-error");
    const text = textarea?.value || JSON.stringify(this.config, null, 2);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        textarea?.select();
        const ok = document.execCommand("copy");
        if (!ok) throw new Error("\u6D4F\u89C8\u5668\u4E0D\u5141\u8BB8\u590D\u5236");
      }
      this.showToast("\u5DE5\u4F5C\u533A\u914D\u7F6E\u5DF2\u590D\u5236\u5230\u526A\u8D34\u677F");
    } catch {
      textarea?.select();
      if (errorEl) errorEl.textContent = "\u81EA\u52A8\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u5168\u9009\u6587\u672C\u6846\u5185\u5BB9\u590D\u5236";
    }
  }
  downloadExport() {
    const text = JSON.stringify(this.config, null, 2) + "\n";
    try {
      const blob = new Blob([text], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "aevora-workspaces.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2e3);
      const errorEl = this.root.querySelector(".workspace-modal .form-error");
      if (errorEl) errorEl.textContent = "";
      this.showToast("\u5DF2\u5F00\u59CB\u4E0B\u8F7D aevora-workspaces.json\uFF1B\u82E5\u672A\u5F39\u51FA\u4E0B\u8F7D\uFF0C\u8BF7\u4F7F\u7528\u300C\u590D\u5236 JSON\u300D");
    } catch (error) {
      const errorEl = this.root.querySelector(".workspace-modal .form-error");
      if (errorEl) errorEl.textContent = `\u4E0B\u8F7D\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}\uFF0C\u8BF7\u4F7F\u7528\u590D\u5236 JSON`;
    }
  }
  // ---------------------------------------------------------------------------
  // Internal drag & drop (items within/across groups)
  // ---------------------------------------------------------------------------
  onInternalDragStart(event) {
    if (!this.editing || this.modal) return;
    const target = event.target;
    const wrap = target.closest(".item-wrap");
    if (!wrap || wrap.getAttribute("draggable") !== "true") {
      event.preventDefault();
      return;
    }
    const itemId = wrap.dataset.itemId;
    const fromGroupId = wrap.dataset.groupId;
    if (!itemId || !fromGroupId) return;
    this.dragState = { itemId, fromGroupId };
    wrap.classList.add("is-dragging");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-aevora-item", JSON.stringify(this.dragState));
      event.dataTransfer.setData("text/plain", itemId);
    }
  }
  onInternalDragOver(event) {
    if (!this.editing || !this.dragState || this.modal) return;
    const target = event.target;
    const groupEl = target.closest(".workspace-group");
    if (!groupEl) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    this.clearDropIndicators();
    groupEl.classList.add("is-drop-target");
    const itemWrap = target.closest(".item-wrap");
    if (itemWrap && itemWrap.dataset.itemId !== this.dragState.itemId && itemWrap.dataset.groupId) {
      const rect = itemWrap.getBoundingClientRect();
      const before = event.clientX < rect.left + rect.width / 2;
      itemWrap.classList.add(before ? "drop-before" : "drop-after");
    }
  }
  onInternalDrop(event) {
    if (!this.editing || !this.dragState || this.modal) return;
    let drag = this.dragState;
    const raw = event.dataTransfer?.getData("application/x-aevora-item");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.itemId && parsed.fromGroupId) drag = parsed;
      } catch {
      }
    }
    const target = event.target;
    const groupEl = target.closest(".workspace-group");
    if (!groupEl?.dataset.groupId) {
      this.clearInternalDrag();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const toGroupId = groupEl.dataset.groupId;
    const sourceGroup = this.config.groups.find((group) => group.id === drag.fromGroupId);
    if (!sourceGroup?.items.some((item) => item.id === drag.itemId)) {
      this.clearInternalDrag();
      return;
    }
    const destination = this.config.groups.find((group) => group.id === toGroupId);
    if (!destination) {
      this.clearInternalDrag();
      return;
    }
    const itemWrap = target.closest(".item-wrap");
    const destinationWithoutDragged = destination.items.filter((item) => item.id !== drag.itemId);
    let targetIndex = destinationWithoutDragged.length;
    if (itemWrap?.dataset.itemId && itemWrap.dataset.itemId !== drag.itemId) {
      const targetItemId = itemWrap.dataset.itemId;
      const targetIndexInDestination = destinationWithoutDragged.findIndex((item) => item.id === targetItemId);
      if (targetIndexInDestination >= 0) {
        const rect = itemWrap.getBoundingClientRect();
        const before = event.clientX < rect.left + rect.width / 2;
        targetIndex = targetIndexInDestination + (before ? 0 : 1);
      }
    }
    const moved = moveItem(this.config, drag.fromGroupId, drag.itemId, toGroupId, targetIndex);
    const changed = moved !== this.config;
    this.clearInternalDrag();
    this.contextMenu = null;
    if (changed) {
      this.applyConfig(moved);
      this.render();
      if (drag.fromGroupId !== toGroupId) {
        const item = sourceGroup.items.find((entry) => entry.id === drag.itemId);
        this.showToast(`\u5DF2\u5C06\u300C${item?.name ?? "\u5FEB\u6377\u5165\u53E3"}\u300D\u79FB\u52A8\u5230\u300C${destination.name}\u300D`);
      }
    }
  }
  clearDropIndicators() {
    this.root.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
    this.root.querySelectorAll(".drop-before").forEach((el) => el.classList.remove("drop-before"));
    this.root.querySelectorAll(".drop-after").forEach((el) => el.classList.remove("drop-after"));
  }
  clearInternalDrag() {
    this.dragState = null;
    this.clearDropIndicators();
    this.root.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
  }
  applyDropHighlight() {
    this.root.querySelectorAll(".workspace-group").forEach((el) => {
      const groupId = el.dataset.groupId;
      el.classList.toggle(
        "external-drop-target",
        this.externalDrag.active && !!groupId && groupId === this.externalDrag.overGroupId
      );
    });
  }
  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------
  showToast(message) {
    this.toastMessage = message;
    const host = this.root.querySelector(".toast-host");
    if (!host) return;
    host.innerHTML = `<div class="toast">${esc(message)}</div>`;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      this.toastMessage = "";
      const current = this.root.querySelector(".toast-host");
      if (current) current.innerHTML = "";
    }, 2800);
  }
};
async function readImageAsIcon(file) {
  if (!file.type.startsWith("image/")) throw new Error("\u8BF7\u9009\u62E9\u56FE\u7247\u6587\u4EF6");
  if (file.size > 4 * 1024 * 1024) throw new Error("\u56FE\u7247\u8FC7\u5927\uFF08\u6700\u5927 4 MB\uFF09");
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("\u65E0\u6CD5\u8BFB\u53D6\u56FE\u7247"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("\u56FE\u7247\u683C\u5F0F\u4E0D\u53D7\u652F\u6301"));
    img.src = dataUrl;
  });
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  const scale = Math.min(size / image.width, size / image.height);
  const drawW = Math.max(1, Math.round(image.width * scale));
  const drawH = Math.max(1, Math.round(image.height * scale));
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(image, Math.round((size - drawW) / 2), Math.round((size - drawH) / 2), drawW, drawH);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return dataUrl;
  }
}

// fliex/desktop-widget-source/workspaces/harness.ts
var STORAGE_KEY = "aevora-workspaces-harness-config";
var BACKUP_KEY = "aevora-workspaces-harness-backup";
var state = {
  lastLaunch: null,
  lastLocation: null,
  lastRect: null,
  editing: false,
  dropHandlers: null,
  extractCalls: 0
};
function fakeIcon(item) {
  const label = encodeURIComponent((item.name || "?").slice(0, 1).toUpperCase());
  const color = item.type === "folder" ? "%23e6b450" : item.type === "file" ? "%2380c8ff" : "%237ad1a0";
  return `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><rect width='48' height='48' rx='12' fill='${color}'/><text x='24' y='32' font-size='24' font-family='Segoe UI' font-weight='600' text-anchor='middle' fill='%23181a20'>${label}</text></svg>`;
}
var root = document.getElementById("workspace-root");
var screenMetrics = {
  width: 1600,
  height: 900,
  availLeft: 0,
  availTop: 0,
  availWidth: 1600,
  availHeight: 900,
  dpr: 1,
  zoom: 1
};
var platform = {
  async readConfig() {
    return localStorage.getItem(STORAGE_KEY);
  },
  async writeConfig(content) {
    localStorage.setItem(STORAGE_KEY, content);
  },
  async writeBackup(content) {
    localStorage.setItem(BACKUP_KEY, content);
  },
  async openEntry(item) {
    state.lastLaunch = { name: item.name, type: item.type, target: item.target };
    console.log("[harness] launch", item.name, item.type, item.target);
  },
  async openLocation(path) {
    state.lastLocation = path;
    console.log("[harness] open location", path);
  },
  async extractIcon(item) {
    state.extractCalls += 1;
    if (item.type === "url" || item.type === "command") return null;
    return fakeIcon(item);
  },
  async setEditing(active) {
    state.editing = active;
  },
  async requestFocus() {
  },
  async setWindowRect(rect) {
    state.lastRect = rect;
    root.style.position = "fixed";
    root.style.left = `${rect.left}px`;
    root.style.top = `${rect.top}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
  },
  getScreen() {
    return screenMetrics;
  },
  async subscribeExternalDrop(handlers) {
    state.dropHandlers = handlers;
    return () => {
      state.dropHandlers = null;
    };
  },
  notify(message) {
    console.log("[harness]", message);
  }
};
var app = new WorkspaceUI(root, platform, normalizeConfig(default_workspaces_default));
function externalDrop(paths, clientX, clientY) {
  state.dropHandlers?.onDrop(paths, clientX, clientY);
}
function externalHover(clientX, clientY) {
  state.dropHandlers?.onHover?.(clientX, clientY);
}
function externalLeave() {
  state.dropHandlers?.onLeave?.();
}
window.__workspaceHarness = {
  state,
  app,
  externalDrop,
  externalHover,
  externalLeave,
  resetStorage() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(BACKUP_KEY);
    location.reload();
  }
};
await app.init();
