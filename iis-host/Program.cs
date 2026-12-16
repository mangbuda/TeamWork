using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
app.UseCors();

// Ensure data directory & SQLite schema exist
var dataDir = Path.Combine(app.Environment.ContentRootPath, "data");
Directory.CreateDirectory(dataDir);
var dbPath = Path.Combine(dataDir, "planner.db");
var connString = new SqliteConnectionStringBuilder { DataSource = dbPath, ForeignKeys = true }.ToString();

SqliteConnection OpenDb()
{
    var conn = new SqliteConnection(connString);
    conn.Open();
    return conn;
}

void InitDb()
{
    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = @"
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT '',
            avatar_url TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '#3B82F6',
            is_active INTEGER NOT NULL DEFAULT 1,
            is_admin INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS clients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            code TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '#6366F1',
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            member_id INTEGER NOT NULL,
            client_id INTEGER,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'In Progress',
            priority TEXT NOT NULL DEFAULT 'Medium',
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            has_target_range INTEGER NOT NULL DEFAULT 0,
            include_weekend INTEGER NOT NULL DEFAULT 0,
            target_value REAL,
            progress_value REAL,
            plan_mandays REAL,
            effort_mandays REAL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tasks_member_dates ON tasks(member_id, start_date, end_date);
        CREATE INDEX IF NOT EXISTS idx_tasks_dates ON tasks(start_date, end_date);
    ";
    cmd.ExecuteNonQuery();

    // Auto-migration for existing databases
    using (var memPragma = conn.CreateCommand())
    {
        memPragma.CommandText = "PRAGMA table_info(members);";
        var memCols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var rdr = memPragma.ExecuteReader())
        {
            while (rdr.Read()) memCols.Add(rdr.GetString(1));
        }
        if (!memCols.Contains("is_admin"))
        {
            using var alterMem = conn.CreateCommand();
            alterMem.CommandText = "ALTER TABLE members ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;";
            alterMem.ExecuteNonQuery();
        }
    }

    using var pragmaCmd = conn.CreateCommand();
    pragmaCmd.CommandText = "PRAGMA table_info(tasks);";
    var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    using (var rdr = pragmaCmd.ExecuteReader())
    {
        while (rdr.Read())
        {
            cols.Add(rdr.GetString(1));
        }
    }
    if (!cols.Contains("include_weekend"))
    {
        using var alterCmd = conn.CreateCommand();
        alterCmd.CommandText = "ALTER TABLE tasks ADD COLUMN include_weekend INTEGER NOT NULL DEFAULT 0;";
        alterCmd.ExecuteNonQuery();
    }
    if (!cols.Contains("target_value"))
    {
        using var alterCmd = conn.CreateCommand();
        alterCmd.CommandText = "ALTER TABLE tasks ADD COLUMN target_value REAL;";
        alterCmd.ExecuteNonQuery();
    }
    if (!cols.Contains("progress_value"))
    {
        using var alterCmd = conn.CreateCommand();
        alterCmd.CommandText = "ALTER TABLE tasks ADD COLUMN progress_value REAL;";
        alterCmd.ExecuteNonQuery();
    }
    if (!cols.Contains("plan_mandays"))
    {
        using var alterCmd = conn.CreateCommand();
        alterCmd.CommandText = "ALTER TABLE tasks ADD COLUMN plan_mandays REAL;";
        alterCmd.ExecuteNonQuery();
    }
    if (!cols.Contains("effort_mandays"))
    {
        using var alterCmd = conn.CreateCommand();
        alterCmd.CommandText = "ALTER TABLE tasks ADD COLUMN effort_mandays REAL;";
        alterCmd.ExecuteNonQuery();
    }
}

InitDb();

static List<Dictionary<string, object?>> ReadAll(SqliteCommand cmd)
{
    var list = new List<Dictionary<string, object?>>();
    using var reader = cmd.ExecuteReader();
    while (reader.Read())
    {
        var row = new Dictionary<string, object?>();
        for (int i = 0; i < reader.FieldCount; i++)
        {
            row[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
        }
        list.Add(row);
    }
    return list;
}

static Dictionary<string, object?>? ReadOne(SqliteCommand cmd)
{
    var all = ReadAll(cmd);
    return all.Count > 0 ? all[0] : null;
}

static string TodayStr() => DateTime.Now.ToString("yyyy-MM-dd");

static bool IsWeekendStr(string ymd)
{
    if (DateTime.TryParseExact(ymd, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var dt))
    {
        return dt.DayOfWeek == DayOfWeek.Saturday || dt.DayOfWeek == DayOfWeek.Sunday;
    }
    return false;
}

static string MakeDefaultAvatar(string name, string color)
{
    var parts = name.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
    string initials = parts.Length >= 2
        ? $"{char.ToUpper(parts[0][0])}{char.ToUpper(parts[1][0])}"
        : (name.Length >= 2 ? name[..2].ToUpper() : (name.Length == 1 ? name.ToUpper() : "TM"));
    var svg = $@"<svg xmlns=""http://www.w3.org/2000/svg"" viewBox=""0 0 120 120"">
      <rect width=""120"" height=""120"" rx=""60"" fill=""{color}""/>
      <text x=""60"" y=""72"" text-anchor=""middle"" font-family=""system-ui, -apple-system, sans-serif"" font-size=""40"" font-weight=""700"" fill=""#ffffff"">{initials}</text>
    </svg>";
    return $"data:image/svg+xml;utf8,{Uri.EscapeDataString(svg)}";
}

static string? GetStr(JsonObject? obj, string key)
{
    if (obj is null || !obj.ContainsKey(key) || obj[key] is null) return null;
    var node = obj[key]!;
    return node.GetValueKind() == JsonValueKind.String ? node.GetValue<string>() : node.ToJsonString().Trim('"');
}

static long? GetLong(JsonObject? obj, string key)
{
    if (obj is null || !obj.ContainsKey(key) || obj[key] is null) return null;
    var node = obj[key]!;
    if (node.GetValueKind() == JsonValueKind.Number) return node.GetValue<long>();
    if (node.GetValueKind() == JsonValueKind.True) return 1;
    if (node.GetValueKind() == JsonValueKind.False) return 0;
    if (long.TryParse(node.ToString(), out var val)) return val;
    return null;
}

static double? GetDouble(JsonObject? obj, string key)
{
    if (obj is null || !obj.ContainsKey(key) || obj[key] is null) return null;
    var node = obj[key]!;
    if (node.GetValueKind() == JsonValueKind.Number) return node.GetValue<double>();
    var s = node.ToString().Trim();
    if (string.IsNullOrEmpty(s)) return null;
    if (double.TryParse(s, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var val))
        return val;
    return null;
}

static (string Start, string End, long HasRange) ResolveDates(JsonObject? body, string? fallbackDate = null)
{
    var rawStart = (GetStr(body, "start_date") ?? "").Trim();
    var rawEnd = (GetStr(body, "end_date") ?? "").Trim();
    var clicked = (GetStr(body, "clicked_date") ?? "").Trim();
    var baseDate = !string.IsNullOrEmpty(clicked) ? clicked : (!string.IsNullOrEmpty(fallbackDate) ? fallbackDate : TodayStr());

    if (string.IsNullOrEmpty(rawStart) && string.IsNullOrEmpty(rawEnd))
        return (baseDate, baseDate, 0);
    if (!string.IsNullOrEmpty(rawStart) && string.IsNullOrEmpty(rawEnd))
        return (rawStart, rawStart, 1);
    if (string.IsNullOrEmpty(rawStart) && !string.IsNullOrEmpty(rawEnd))
        return (string.CompareOrdinal(baseDate, rawEnd) <= 0 ? baseDate : rawEnd, rawEnd, 1);

    return string.CompareOrdinal(rawStart, rawEnd) <= 0
        ? (rawStart, rawEnd, 1)
        : (rawEnd, rawStart, 1);
}

const string TASK_SELECT = @"
    SELECT
        t.*,
        m.name as member_name,
        m.is_active as member_is_active,
        m.is_admin as member_is_admin,
        c.name as client_name,
        c.code as client_code,
        c.color as client_color
    FROM tasks t
    JOIN members m ON m.id = t.member_id
    LEFT JOIN clients c ON c.id = t.client_id
";

// ================= HEALTH =================
app.MapGet("/api/health", () => Results.Json(new { ok = true }));

// ================= MEMBERS =================
app.MapGet("/api/members", (HttpRequest req) =>
{
    var activeOnly = req.Query["activeOnly"] == "true";
    var excludeAdmin = req.Query["excludeAdmin"] == "true";
    var conds = new List<string>();
    if (activeOnly) conds.Add("is_active = 1");
    if (excludeAdmin) conds.Add("is_admin = 0");
    var where = conds.Count > 0 ? $"WHERE {string.Join(" AND ", conds)}" : "";
    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = $"SELECT * FROM members {where} ORDER BY is_active DESC, name ASC";
    return Results.Json(ReadAll(cmd));
});

app.MapPost("/api/members", async (HttpRequest req) =>
{
    var body = await JsonNode.ParseAsync(req.Body) as JsonObject;
    var name = (GetStr(body, "name") ?? "").Trim();
    if (string.IsNullOrEmpty(name)) return Results.BadRequest(new { error = "Nama member wajib diisi" });

    var role = (GetStr(body, "role") ?? "").Trim();
    var color = (GetStr(body, "color") ?? "#3B82F6").Trim();
    if (string.IsNullOrEmpty(color)) color = "#3B82F6";
    var avatar = (GetStr(body, "avatar_url") ?? "").Trim();
    if (string.IsNullOrEmpty(avatar)) avatar = MakeDefaultAvatar(name, color);
    var isActive = (GetLong(body, "is_active") ?? 1) != 0 ? 1L : 0L;
    var now = DateTime.UtcNow.ToString("O");

    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = @"INSERT INTO members (name, role, avatar_url, color, is_active, created_at)
                        VALUES ($n, $r, $a, $c, $act, $now); SELECT last_insert_rowid();";
    cmd.Parameters.AddWithValue("$n", name);
    cmd.Parameters.AddWithValue("$r", role);
    cmd.Parameters.AddWithValue("$a", avatar);
    cmd.Parameters.AddWithValue("$c", color);
    cmd.Parameters.AddWithValue("$act", isActive);
    cmd.Parameters.AddWithValue("$now", now);
    var id = (long)cmd.ExecuteScalar()!;

    using var getCmd = conn.CreateCommand();
    getCmd.CommandText = "SELECT * FROM members WHERE id = $id";
    getCmd.Parameters.AddWithValue("$id", id);
    return Results.Json(ReadOne(getCmd), statusCode: 201);
});

app.MapPut("/api/members/{id:long}", async (long id, HttpRequest req) =>
{
    var body = await JsonNode.ParseAsync(req.Body) as JsonObject;
    using var conn = OpenDb();
    using var findCmd = conn.CreateCommand();
    findCmd.CommandText = "SELECT * FROM members WHERE id = $id";
    findCmd.Parameters.AddWithValue("$id", id);
    var existing = ReadOne(findCmd);
    if (existing is null) return Results.NotFound(new { error = "Member tidak ditemukan" });

    var nextName = body?.ContainsKey("name") == true ? (GetStr(body, "name") ?? "").Trim() : Convert.ToString(existing["name"]) ?? "";
    if (string.IsNullOrEmpty(nextName)) return Results.BadRequest(new { error = "Nama member tidak boleh kosong" });

    var nextRole = body?.ContainsKey("role") == true ? (GetStr(body, "role") ?? "").Trim() : Convert.ToString(existing["role"]) ?? "";
    var nextColor = body?.ContainsKey("color") == true ? (GetStr(body, "color") ?? "#3B82F6").Trim() : Convert.ToString(existing["color"]) ?? "#3B82F6";
    var nextAvatar = body?.ContainsKey("avatar_url") == true
        ? (string.IsNullOrWhiteSpace(GetStr(body, "avatar_url")) ? MakeDefaultAvatar(nextName, nextColor) : GetStr(body, "avatar_url")!.Trim())
        : Convert.ToString(existing["avatar_url"]) ?? "";
    var nextActive = body?.ContainsKey("is_active") == true
        ? ((GetLong(body, "is_active") ?? 0) != 0 ? 1L : 0L)
        : Convert.ToInt64(existing["is_active"]);

    using var updCmd = conn.CreateCommand();
    updCmd.CommandText = "UPDATE members SET name = $n, role = $r, avatar_url = $a, color = $c, is_active = $act WHERE id = $id";
    updCmd.Parameters.AddWithValue("$n", nextName);
    updCmd.Parameters.AddWithValue("$r", nextRole);
    updCmd.Parameters.AddWithValue("$a", nextAvatar);
    updCmd.Parameters.AddWithValue("$c", nextColor);
    updCmd.Parameters.AddWithValue("$act", nextActive);
    updCmd.Parameters.AddWithValue("$id", id);
    updCmd.ExecuteNonQuery();

    return Results.Json(ReadOne(findCmd));
});

app.MapDelete("/api/members/{id:long}", (long id) =>
{
    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = "DELETE FROM members WHERE id = $id";
    cmd.Parameters.AddWithValue("$id", id);
    if (cmd.ExecuteNonQuery() == 0) return Results.NotFound(new { error = "Member tidak ditemukan" });
    return Results.Json(new { deleted = true });
});

// ================= CLIENTS =================
app.MapGet("/api/clients", () =>
{
    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = @"
        SELECT c.*, COUNT(t.id) as task_count
        FROM clients c
        LEFT JOIN tasks t ON t.client_id = c.id
        GROUP BY c.id
        ORDER BY c.name ASC";
    return Results.Json(ReadAll(cmd));
});

app.MapPost("/api/clients", async (HttpRequest req) =>
{
    var body = await JsonNode.ParseAsync(req.Body) as JsonObject;
    var name = (GetStr(body, "name") ?? "").Trim();
    if (string.IsNullOrEmpty(name)) return Results.BadRequest(new { error = "Nama client wajib diisi" });

    var code = (GetStr(body, "code") ?? "").Trim();
    if (string.IsNullOrEmpty(code)) code = name[..Math.Min(6, name.Length)].ToUpper();
    var color = (GetStr(body, "color") ?? "#6366F1").Trim();
    if (string.IsNullOrEmpty(color)) color = "#6366F1";
    var desc = (GetStr(body, "description") ?? "").Trim();
    var now = DateTime.UtcNow.ToString("O");

    using var conn = OpenDb();
    try
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = @"INSERT INTO clients (name, code, color, description, created_at)
                            VALUES ($n, $code, $c, $d, $now); SELECT last_insert_rowid();";
        cmd.Parameters.AddWithValue("$n", name);
        cmd.Parameters.AddWithValue("$code", code);
        cmd.Parameters.AddWithValue("$c", color);
        cmd.Parameters.AddWithValue("$d", desc);
        cmd.Parameters.AddWithValue("$now", now);
        var id = (long)cmd.ExecuteScalar()!;

        using var getCmd = conn.CreateCommand();
        getCmd.CommandText = "SELECT *, 0 as task_count FROM clients WHERE id = $id";
        getCmd.Parameters.AddWithValue("$id", id);
        return Results.Json(ReadOne(getCmd), statusCode: 201);
    }
    catch (SqliteException ex) when (ex.SqliteErrorCode == 19)
    {
        return Results.Conflict(new { error = "Nama client sudah ada" });
    }
});

app.MapPut("/api/clients/{id:long}", async (long id, HttpRequest req) =>
{
    var body = await JsonNode.ParseAsync(req.Body) as JsonObject;
    using var conn = OpenDb();
    using var findCmd = conn.CreateCommand();
    findCmd.CommandText = "SELECT * FROM clients WHERE id = $id";
    findCmd.Parameters.AddWithValue("$id", id);
    var existing = ReadOne(findCmd);
    if (existing is null) return Results.NotFound(new { error = "Client tidak ditemukan" });

    var nextName = body?.ContainsKey("name") == true ? (GetStr(body, "name") ?? "").Trim() : Convert.ToString(existing["name"]) ?? "";
    if (string.IsNullOrEmpty(nextName)) return Results.BadRequest(new { error = "Nama client tidak boleh kosong" });
    var nextCode = body?.ContainsKey("code") == true ? (GetStr(body, "code") ?? "").Trim() : Convert.ToString(existing["code"]) ?? "";
    var nextColor = body?.ContainsKey("color") == true ? (GetStr(body, "color") ?? "#6366F1").Trim() : Convert.ToString(existing["color"]) ?? "#6366F1";
    var nextDesc = body?.ContainsKey("description") == true ? (GetStr(body, "description") ?? "").Trim() : Convert.ToString(existing["description"]) ?? "";

    try
    {
        using var updCmd = conn.CreateCommand();
        updCmd.CommandText = "UPDATE clients SET name = $n, code = $code, color = $c, description = $d WHERE id = $id";
        updCmd.Parameters.AddWithValue("$n", nextName);
        updCmd.Parameters.AddWithValue("$code", nextCode);
        updCmd.Parameters.AddWithValue("$c", nextColor);
        updCmd.Parameters.AddWithValue("$d", nextDesc);
        updCmd.Parameters.AddWithValue("$id", id);
        updCmd.ExecuteNonQuery();

        using var getCmd = conn.CreateCommand();
        getCmd.CommandText = @"
            SELECT c.*, COUNT(t.id) as task_count
            FROM clients c
            LEFT JOIN tasks t ON t.client_id = c.id
            WHERE c.id = $id
            GROUP BY c.id";
        getCmd.Parameters.AddWithValue("$id", id);
        return Results.Json(ReadOne(getCmd));
    }
    catch (SqliteException ex) when (ex.SqliteErrorCode == 19)
    {
        return Results.Conflict(new { error = "Nama client sudah digunakan" });
    }
});

app.MapDelete("/api/clients/{id:long}", (long id) =>
{
    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = "DELETE FROM clients WHERE id = $id";
    cmd.Parameters.AddWithValue("$id", id);
    if (cmd.ExecuteNonQuery() == 0) return Results.NotFound(new { error = "Client tidak ditemukan" });
    return Results.Json(new { deleted = true });
});

// ================= TASKS =================
app.MapGet("/api/tasks", (HttpRequest req) =>
{
    var start = req.Query["start"].ToString();
    var end = req.Query["end"].ToString();
    var memberId = req.Query["memberId"].ToString();
    var clientId = req.Query["clientId"].ToString();
    var activeOnly = req.Query["activeMembersOnly"] == "true";
    var excludeAdmin = req.Query["excludeAdmin"] == "true";

    var conditions = new List<string>();
    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();

    if (!string.IsNullOrEmpty(start) && !string.IsNullOrEmpty(end))
    {
        conditions.Add("t.start_date <= $end AND t.end_date >= $start");
        cmd.Parameters.AddWithValue("$end", end);
        cmd.Parameters.AddWithValue("$start", start);
    }
    else if (!string.IsNullOrEmpty(start))
    {
        conditions.Add("t.end_date >= $start");
        cmd.Parameters.AddWithValue("$start", start);
    }
    else if (!string.IsNullOrEmpty(end))
    {
        conditions.Add("t.start_date <= $end");
        cmd.Parameters.AddWithValue("$end", end);
    }

    if (long.TryParse(memberId, out var mid))
    {
        conditions.Add("t.member_id = $mid");
        cmd.Parameters.AddWithValue("$mid", mid);
    }
    if (long.TryParse(clientId, out var cid))
    {
        conditions.Add("t.client_id = $cid");
        cmd.Parameters.AddWithValue("$cid", cid);
    }
    if (activeOnly)
    {
        conditions.Add("m.is_active = 1");
    }
    if (excludeAdmin)
    {
        conditions.Add("m.is_admin = 0");
    }

    var where = conditions.Count > 0 ? $"WHERE {string.Join(" AND ", conditions)}" : "";
    cmd.CommandText = $"{TASK_SELECT} {where} ORDER BY t.start_date ASC, t.id DESC";
    return Results.Json(ReadAll(cmd));
});

app.MapPost("/api/tasks", async (HttpRequest req) =>
{
    var body = await JsonNode.ParseAsync(req.Body) as JsonObject;
    var memberId = GetLong(body, "member_id");
    var title = (GetStr(body, "title") ?? "").Trim();
    if (memberId is null || memberId <= 0) return Results.BadRequest(new { error = "Member wajib dipilih" });
    if (string.IsNullOrEmpty(title)) return Results.BadRequest(new { error = "Judul task wajib diisi" });

    var clientId = GetLong(body, "client_id");
    var desc = (GetStr(body, "description") ?? "").Trim();
    var status = (GetStr(body, "status") ?? "In Progress").Trim();
    if (string.IsNullOrEmpty(status)) status = "In Progress";
    var priority = (GetStr(body, "priority") ?? "Medium").Trim();
    if (string.IsNullOrEmpty(priority)) priority = "Medium";
    var (startDate, endDate, hasRange) = ResolveDates(body);
    long includeWeekend = body?.ContainsKey("include_weekend") == true
        ? ((GetLong(body, "include_weekend") ?? 0) != 0 ? 1L : 0L)
        : (startDate == endDate && IsWeekendStr(startDate) ? 1L : 0L);
    var targetVal = GetDouble(body, "target_value");
    var progressVal = GetDouble(body, "progress_value");
    var planMandays = GetDouble(body, "plan_mandays");
    var effortMandays = GetDouble(body, "effort_mandays");
    var now = DateTime.UtcNow.ToString("O");

    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = @"
        INSERT INTO tasks (member_id, client_id, title, description, status, priority, start_date, end_date, has_target_range, include_weekend, target_value, progress_value, plan_mandays, effort_mandays, created_at, updated_at)
        VALUES ($mid, $cid, $t, $d, $st, $pr, $sd, $ed, $hr, $iw, $tv, $pv, $pm, $em, $now, $now);
        SELECT last_insert_rowid();";
    cmd.Parameters.AddWithValue("$mid", memberId.Value);
    cmd.Parameters.AddWithValue("$cid", clientId.HasValue && clientId.Value > 0 ? clientId.Value : DBNull.Value);
    cmd.Parameters.AddWithValue("$t", title);
    cmd.Parameters.AddWithValue("$d", desc);
    cmd.Parameters.AddWithValue("$st", status);
    cmd.Parameters.AddWithValue("$pr", priority);
    cmd.Parameters.AddWithValue("$sd", startDate);
    cmd.Parameters.AddWithValue("$ed", endDate);
    cmd.Parameters.AddWithValue("$hr", hasRange);
    cmd.Parameters.AddWithValue("$iw", includeWeekend);
    cmd.Parameters.AddWithValue("$tv", targetVal.HasValue ? targetVal.Value : DBNull.Value);
    cmd.Parameters.AddWithValue("$pv", progressVal.HasValue ? progressVal.Value : DBNull.Value);
    cmd.Parameters.AddWithValue("$pm", planMandays.HasValue ? planMandays.Value : DBNull.Value);
    cmd.Parameters.AddWithValue("$em", effortMandays.HasValue ? effortMandays.Value : DBNull.Value);
    cmd.Parameters.AddWithValue("$now", now);
    var id = (long)cmd.ExecuteScalar()!;

    using var getCmd = conn.CreateCommand();
    getCmd.CommandText = $"{TASK_SELECT} WHERE t.id = $id";
    getCmd.Parameters.AddWithValue("$id", id);
    return Results.Json(ReadOne(getCmd), statusCode: 201);
});

app.MapPost("/api/tasks/bulk", async (HttpRequest req) =>
{
    var body = await JsonNode.ParseAsync(req.Body) as JsonObject;
    var memberId = GetLong(body, "member_id");
    var itemsNode = body?["items"] as JsonArray;

    if (memberId is null || memberId <= 0)
        return Results.BadRequest(new { error = "Team member wajib dipilih" });
    if (itemsNode is null || itemsNode.Count == 0)
        return Results.BadRequest(new { error = "Tidak ada data task untuk diupload" });

    using var conn = OpenDb();
    using var checkMem = conn.CreateCommand();
    checkMem.CommandText = "SELECT id FROM members WHERE id = $id";
    checkMem.Parameters.AddWithValue("$id", memberId.Value);
    if (checkMem.ExecuteScalar() is null)
        return Results.NotFound(new { error = "Team member tidak ditemukan" });

    var clientLookup = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
    using (var cliCmd = conn.CreateCommand())
    {
        cliCmd.CommandText = "SELECT id, name, code FROM clients";
        using var rdr = cliCmd.ExecuteReader();
        while (rdr.Read())
        {
            var cid = rdr.GetInt64(0);
            var cname = rdr.IsDBNull(1) ? "" : rdr.GetString(1).Trim();
            var ccode = rdr.IsDBNull(2) ? "" : rdr.GetString(2).Trim();
            if (!string.IsNullOrEmpty(ccode)) clientLookup[ccode] = cid;
            if (!string.IsNullOrEmpty(cname)) clientLookup[cname] = cid;
        }
    }

    var now = DateTime.UtcNow.ToString("O");
    int inserted = 0;
    int skipped = 0;
    var errors = new List<string>();

    using var tx = conn.BeginTransaction();
    try
    {
        for (int i = 0; i < itemsNode.Count; i++)
        {
            var item = itemsNode[i] as JsonObject;
            var title = (GetStr(item, "title") ?? "").Trim();
            var rawStart = (GetStr(item, "start_date") ?? "").Trim();
            var rawEnd = (GetStr(item, "end_date") ?? "").Trim();
            var rawCode = (GetStr(item, "client_code") ?? "").Trim();

            if (string.IsNullOrEmpty(title) || string.IsNullOrEmpty(rawStart))
            {
                skipped++;
                errors.Add($"Baris {i + 1}: task dan tanggal start wajib diisi");
                continue;
            }

            string startDate = rawStart;
            string endDate = string.IsNullOrEmpty(rawEnd) ? rawStart : rawEnd;
            if (string.CompareOrdinal(endDate, startDate) < 0)
            {
                (startDate, endDate) = (endDate, startDate);
            }
            long hasRange = string.IsNullOrEmpty(rawEnd) ? 0L : 1L;
            long includeWeekend = (startDate == endDate && IsWeekendStr(startDate)) ? 1L : 0L;
            object clientIdVal = (!string.IsNullOrEmpty(rawCode) && clientLookup.TryGetValue(rawCode, out var matchedCid))
                ? matchedCid
                : DBNull.Value;

            using var ins = conn.CreateCommand();
            ins.Transaction = tx;
            ins.CommandText = @"
                INSERT INTO tasks (member_id, client_id, title, description, status, priority, start_date, end_date, has_target_range, include_weekend, created_at, updated_at)
                VALUES ($mid, $cid, $t, '', 'In Progress', 'Medium', $sd, $ed, $hr, $iw, $now, $now)";
            ins.Parameters.AddWithValue("$mid", memberId.Value);
            ins.Parameters.AddWithValue("$cid", clientIdVal);
            ins.Parameters.AddWithValue("$t", title);
            ins.Parameters.AddWithValue("$sd", startDate);
            ins.Parameters.AddWithValue("$ed", endDate);
            ins.Parameters.AddWithValue("$hr", hasRange);
            ins.Parameters.AddWithValue("$iw", includeWeekend);
            ins.Parameters.AddWithValue("$now", now);
            ins.ExecuteNonQuery();
            inserted++;
        }
        tx.Commit();
    }
    catch
    {
        tx.Rollback();
        throw;
    }

    return Results.Json(new { inserted, skipped, errors }, statusCode: 201);
});

app.MapPut("/api/tasks/{id:long}", async (long id, HttpRequest req) =>
{
    var body = await JsonNode.ParseAsync(req.Body) as JsonObject;
    using var conn = OpenDb();
    using var findCmd = conn.CreateCommand();
    findCmd.CommandText = "SELECT * FROM tasks WHERE id = $id";
    findCmd.Parameters.AddWithValue("$id", id);
    var existing = ReadOne(findCmd);
    if (existing is null) return Results.NotFound(new { error = "Task tidak ditemukan" });

    var memberId = body?.ContainsKey("member_id") == true ? (GetLong(body, "member_id") ?? Convert.ToInt64(existing["member_id"])) : Convert.ToInt64(existing["member_id"]);
    object clientIdVal = existing["client_id"] ?? DBNull.Value;
    if (body?.ContainsKey("client_id") == true)
    {
        var cid = GetLong(body, "client_id");
        clientIdVal = cid.HasValue && cid.Value > 0 ? cid.Value : DBNull.Value;
    }

    var title = body?.ContainsKey("title") == true ? (GetStr(body, "title") ?? "").Trim() : Convert.ToString(existing["title"]) ?? "";
    if (string.IsNullOrEmpty(title)) return Results.BadRequest(new { error = "Judul task tidak boleh kosong" });

    var desc = body?.ContainsKey("description") == true ? (GetStr(body, "description") ?? "").Trim() : Convert.ToString(existing["description"]) ?? "";
    var status = body?.ContainsKey("status") == true ? (GetStr(body, "status") ?? "In Progress").Trim() : Convert.ToString(existing["status"]) ?? "In Progress";
    var priority = body?.ContainsKey("priority") == true ? (GetStr(body, "priority") ?? "Medium").Trim() : Convert.ToString(existing["priority"]) ?? "Medium";

    var startDate = Convert.ToString(existing["start_date"]) ?? TodayStr();
    var endDate = Convert.ToString(existing["end_date"]) ?? startDate;
    var hasRange = Convert.ToInt64(existing["has_target_range"]);
    var includeWeekend = body?.ContainsKey("include_weekend") == true
        ? ((GetLong(body, "include_weekend") ?? 0) != 0 ? 1L : 0L)
        : (existing.ContainsKey("include_weekend") && existing["include_weekend"] is not null ? Convert.ToInt64(existing["include_weekend"]) : 0L);

    object targetValObj = existing.ContainsKey("target_value") && existing["target_value"] is not null ? existing["target_value"]! : DBNull.Value;
    if (body?.ContainsKey("target_value") == true)
    {
        var tv = GetDouble(body, "target_value");
        targetValObj = tv.HasValue ? tv.Value : DBNull.Value;
    }

    object progressValObj = existing.ContainsKey("progress_value") && existing["progress_value"] is not null ? existing["progress_value"]! : DBNull.Value;
    if (body?.ContainsKey("progress_value") == true)
    {
        var pv = GetDouble(body, "progress_value");
        progressValObj = pv.HasValue ? pv.Value : DBNull.Value;
    }

    object planMandaysObj = existing.ContainsKey("plan_mandays") && existing["plan_mandays"] is not null ? existing["plan_mandays"]! : DBNull.Value;
    if (body?.ContainsKey("plan_mandays") == true)
    {
        var pm = GetDouble(body, "plan_mandays");
        planMandaysObj = pm.HasValue ? pm.Value : DBNull.Value;
    }

    object effortMandaysObj = existing.ContainsKey("effort_mandays") && existing["effort_mandays"] is not null ? existing["effort_mandays"]! : DBNull.Value;
    if (body?.ContainsKey("effort_mandays") == true)
    {
        var em = GetDouble(body, "effort_mandays");
        effortMandaysObj = em.HasValue ? em.Value : DBNull.Value;
    }

    if (body?.ContainsKey("start_date") == true || body?.ContainsKey("end_date") == true)
    {
        var resolved = ResolveDates(body, startDate);
        startDate = resolved.Start;
        endDate = resolved.End;
        hasRange = resolved.HasRange;
    }

    var now = DateTime.UtcNow.ToString("O");
    using var updCmd = conn.CreateCommand();
    updCmd.CommandText = @"
        UPDATE tasks
        SET member_id = $mid, client_id = $cid, title = $t, description = $d, status = $st, priority = $pr,
            start_date = $sd, end_date = $ed, has_target_range = $hr, include_weekend = $iw,
            target_value = $tv, progress_value = $pv, plan_mandays = $pm, effort_mandays = $em, updated_at = $now
        WHERE id = $id";
    updCmd.Parameters.AddWithValue("$mid", memberId);
    updCmd.Parameters.AddWithValue("$cid", clientIdVal);
    updCmd.Parameters.AddWithValue("$t", title);
    updCmd.Parameters.AddWithValue("$d", desc);
    updCmd.Parameters.AddWithValue("$st", status);
    updCmd.Parameters.AddWithValue("$pr", priority);
    updCmd.Parameters.AddWithValue("$sd", startDate);
    updCmd.Parameters.AddWithValue("$ed", endDate);
    updCmd.Parameters.AddWithValue("$hr", hasRange);
    updCmd.Parameters.AddWithValue("$iw", includeWeekend);
    updCmd.Parameters.AddWithValue("$tv", targetValObj);
    updCmd.Parameters.AddWithValue("$pv", progressValObj);
    updCmd.Parameters.AddWithValue("$pm", planMandaysObj);
    updCmd.Parameters.AddWithValue("$em", effortMandaysObj);
    updCmd.Parameters.AddWithValue("$now", now);
    updCmd.Parameters.AddWithValue("$id", id);
    updCmd.ExecuteNonQuery();

    using var getCmd = conn.CreateCommand();
    getCmd.CommandText = $"{TASK_SELECT} WHERE t.id = $id";
    getCmd.Parameters.AddWithValue("$id", id);
    return Results.Json(ReadOne(getCmd));
});

app.MapDelete("/api/tasks/{id:long}", (long id) =>
{
    using var conn = OpenDb();
    using var cmd = conn.CreateCommand();
    cmd.CommandText = "DELETE FROM tasks WHERE id = $id";
    cmd.Parameters.AddWithValue("$id", id);
    if (cmd.ExecuteNonQuery() == 0) return Results.NotFound(new { error = "Task tidak ditemukan" });
    return Results.Json(new { deleted = true });
});

// ================= DASHBOARDS =================
app.MapGet("/api/dashboard/monthly", (HttpRequest req) =>
{
    var now = DateTime.Now;
    int year = int.TryParse(req.Query["year"], out var y) && y > 0 ? y : now.Year;
    int month = int.TryParse(req.Query["month"], out var m) && m >= 1 && m <= 12 ? m : now.Month;
    var today = !string.IsNullOrWhiteSpace(req.Query["today"]) ? req.Query["today"].ToString() : TodayStr();
    var excludeAdmin = req.Query["excludeAdmin"] == "true";

    var monthStart = $"{year:D4}-{month:D2}-01";
    var lastDay = DateTime.DaysInMonth(year, month);
    var monthEnd = $"{year:D4}-{month:D2}-{lastDay:D2}";

    var adminMemberClause = excludeAdmin ? " AND is_admin = 0" : "";
    var adminTaskClause = excludeAdmin ? " AND m.is_admin = 0" : "";

    using var conn = OpenDb();

    using var memCmd = conn.CreateCommand();
    memCmd.CommandText = $"SELECT * FROM members WHERE is_active = 1{adminMemberClause} ORDER BY name ASC";
    var members = ReadAll(memCmd);

    using var monthCmd = conn.CreateCommand();
    monthCmd.CommandText = $"{TASK_SELECT} WHERE m.is_active = 1{adminTaskClause} AND t.start_date <= $me AND t.end_date >= $ms ORDER BY t.start_date ASC, t.id DESC";
    monthCmd.Parameters.AddWithValue("$me", monthEnd);
    monthCmd.Parameters.AddWithValue("$ms", monthStart);
    var monthTasks = ReadAll(monthCmd);

    var todayWeekendClause = IsWeekendStr(today) ? " AND t.include_weekend = 1" : "";
    using var todayCmd = conn.CreateCommand();
    todayCmd.CommandText = $"{TASK_SELECT} WHERE m.is_active = 1{adminTaskClause} AND t.start_date <= $td AND t.end_date >= $td{todayWeekendClause} ORDER BY t.priority DESC, t.id DESC";
    todayCmd.Parameters.AddWithValue("$td", today);
    var todayTasks = ReadAll(todayCmd);

    return Results.Json(new
    {
        year,
        month,
        today,
        monthStart,
        monthEnd,
        members,
        todayTasks,
        monthTasks
    });
});

app.MapGet("/api/dashboard/yearly", (HttpRequest req) =>
{
    int year = int.TryParse(req.Query["year"], out var y) && y > 0 ? y : DateTime.Now.Year;
    var excludeAdmin = req.Query["excludeAdmin"] == "true";
    var yearStart = $"{year:D4}-01-01";
    var yearEnd = $"{year:D4}-12-31";

    var adminMemberClause = excludeAdmin ? " AND is_admin = 0" : "";
    var adminTaskClause = excludeAdmin ? " AND m.is_admin = 0" : "";

    using var conn = OpenDb();

    using var memCmd = conn.CreateCommand();
    memCmd.CommandText = $"SELECT * FROM members WHERE is_active = 1{adminMemberClause} ORDER BY name ASC";
    var members = ReadAll(memCmd);

    using var taskCmd = conn.CreateCommand();
    taskCmd.CommandText = $"{TASK_SELECT} WHERE m.is_active = 1{adminTaskClause} AND t.start_date <= $ye AND t.end_date >= $ys ORDER BY t.start_date DESC, t.id DESC";
    taskCmd.Parameters.AddWithValue("$ye", yearEnd);
    taskCmd.Parameters.AddWithValue("$ys", yearStart);
    var tasks = ReadAll(taskCmd);

    return Results.Json(new { year, members, tasks });
});

// Serve React SPA from wwwroot
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapFallbackToFile("index.html");

app.Run();
