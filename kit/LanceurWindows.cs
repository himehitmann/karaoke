// Compatible avec le compilateur de Windows PowerShell 5.1 / .NET Framework.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

public static class HimeServer
{
    const int FirstPort = 48173;
    const string Host = "127.0.0.1";
    static readonly Regex Range = new Regex(@"^bytes=([0-9]{0,18})-([0-9]{0,18})$", RegexOptions.IgnoreCase);

    static Dictionary<string, string> Inventory(string root)
    {
        var assets = new Dictionary<string, string>(StringComparer.Ordinal);
        using (var sha = SHA256.Create())
        {
            foreach (var row in File.ReadLines(Path.Combine(root, "SHA256SUMS")))
            {
                if (row.Length < 67 || row.Substring(64, 2) != "  ") throw new InvalidDataException("Inventaire invalide.");
                string name = row.Substring(66);
                if (name.IndexOfAny(new char[] { (char)92, (char)58, (char)13, (char)10, (char)9 }) >= 0) throw new InvalidDataException("Chemin invalide.");
                string path = root;
                foreach (string segment in name.Split('/'))
                {
                    if (segment == "" || segment == "." || segment == "..") throw new InvalidDataException("Chemin invalide.");
                    path = Path.Combine(path, segment);
                    if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) throw new InvalidDataException("Lien interdit : " + name);
                }
                using (var file = File.OpenRead(path))
                {
                    string digest = BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
                    if (digest != row.Substring(0, 64)) throw new InvalidDataException("Fichier altere : " + name);
                }
                if (name.StartsWith("dist/", StringComparison.Ordinal) && name != "dist/.nojekyll") assets.Add(name.Substring(5), path);
            }
        }
        foreach (var name in new[] { "sw.js", "index.html", "offline-assets.json" })
            if (!assets.ContainsKey(name)) throw new InvalidDataException("Inventaire incomplet.");
        return assets;
    }

    static TcpListener Listen(string root)
    {
        string record = Path.Combine(root, ".hime-port");
        string chosen = Environment.GetEnvironmentVariable("HIME_PORT");
        if (chosen == null && File.Exists(record)) chosen = File.ReadAllText(record).Trim();
        int port = FirstPort;
        if (chosen != null && (!Int32.TryParse(chosen, NumberStyles.None, CultureInfo.InvariantCulture, out port) || port < 1 || port > 65535))
            throw new InvalidDataException("Port invalide.");
        int last = chosen == null ? FirstPort + 15 : port;
        for (; port <= last; port++)
        {
            var listener = new TcpListener(IPAddress.Loopback, port);
            listener.ExclusiveAddressUse = true;
            try { listener.Start(64); }
            catch (SocketException e)
            {
                listener.Stop();
                if (e.SocketErrorCode == SocketError.AddressAlreadyInUse || e.SocketErrorCode == SocketError.AccessDenied) continue;
                throw;
            }
            if (chosen == null)
            {
                try
                {
                    using (var s = new FileStream(record, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        byte[] bytes = Encoding.ASCII.GetBytes(port.ToString(CultureInfo.InvariantCulture) + "\n");
                        s.Write(bytes, 0, bytes.Length);
                    }
                }
                catch (IOException) { listener.Stop(); throw new IOException("Port non memorise. Relance le kit ou fixe HIME_PORT."); }
                catch (UnauthorizedAccessException) { listener.Stop(); throw new IOException("Dossier en lecture seule. Fixe HIME_PORT."); }
            }
            return listener;
        }
        throw new IOException("Port occupe. Ferme l'autre lanceur ou fixe HIME_PORT pour une autre origine.");
    }

    static string Mime(string path)
    {
        switch (Path.GetExtension(path))
        {
            case ".html": return "text/html; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".js": case ".mjs": return "text/javascript";
            case ".wasm": return "application/wasm";
            case ".json": return "application/json";
            case ".txt": return "text/plain; charset=utf-8";
            default: return "application/octet-stream";
        }
    }

    static void Headers(Stream output, string status, long length, string extra)
    {
        string text = "HTTP/1.1 " + status + "\r\nConnection: close\r\nCache-Control: no-store\r\n" +
            "X-Content-Type-Options: nosniff\r\nX-Robots-Tag: noindex, nofollow\r\nX-DNS-Prefetch-Control: off\r\n" +
            "Content-Length: " + length.ToString(CultureInfo.InvariantCulture) + "\r\n" + extra + "\r\n";
        byte[] bytes = Encoding.ASCII.GetBytes(text);
        output.Write(bytes, 0, bytes.Length);
    }

    static string[] ReadHeaders(Stream input)
    {
        var data = new byte[16384];
        for (int count = 0; count < data.Length; count++)
        {
            int b = input.ReadByte();
            if (b < 0) return null;
            data[count] = (byte)b;
            if (count >= 3 && data[count-3] == 13 && data[count-2] == 10 && data[count-1] == 13 && b == 10)
                return Encoding.ASCII.GetString(data, 0, count-3).Split(new[] { "\r\n" }, StringSplitOptions.None);
        }
        return null;
    }

    static void Serve(TcpClient client, string hostPort, string prefix, Dictionary<string, string> assets, System.Collections.Hashtable types)
    {
        using (client)
        {
            client.ReceiveTimeout = 15000;
            client.SendTimeout = 30000;
            using (var stream = client.GetStream())
            using (var input = new BufferedStream(stream, 4096))
            {
                string[] lines = ReadHeaders(input);
                if (lines == null) return;
                string[] start = lines[0].Split(' ');
                if (start.Length != 3) { Headers(stream, "400 Bad Request", 0, ""); return; }
                bool head = start[0] == "HEAD";
                if (!head && start[0] != "GET") { Headers(stream, "405 Method Not Allowed", 0, "Allow: GET, HEAD\r\n"); return; }
                string host = null, range = null;
                for (int i = 1; i < lines.Length; i++)
                {
                    int split = lines[i].IndexOf(':');
                    if (split < 1) { Headers(stream, "400 Bad Request", 0, ""); return; }
                    string name = lines[i].Substring(0, split);
                    string value = lines[i].Substring(split+1).Trim();
                    if (name.Equals("Host", StringComparison.OrdinalIgnoreCase)) host = value;
                    if (name.Equals("Range", StringComparison.OrdinalIgnoreCase)) range = value;
                }
                if (host != hostPort) { Headers(stream, "403 Forbidden", 0, ""); return; }
                string target = start[1], encoded = target.Split('?')[0], raw = Uri.UnescapeDataString(encoded);
                if (prefix != "/" && raw == prefix.TrimEnd('/'))
                {
                    Headers(stream, "308 Permanent Redirect", 0, "Location: " + prefix + target.Substring(encoded.Length) + "\r\n");
                    return;
                }
                if (!raw.StartsWith(prefix, StringComparison.Ordinal)) { Headers(stream, "404 Not Found", 0, ""); return; }
                string key = raw.Substring(prefix.Length), file;
                if (!assets.TryGetValue(key.Length == 0 ? "index.html" : key, out file)) { Headers(stream, "404 Not Found", 0, ""); return; }
                using (var body = File.OpenRead(file))
                {
                    long size = body.Length, lo = 0, hi = size-1;
                    bool partial = !head && range != null;
                    string extra = "Content-Type: " + ((string)types[key.Length == 0 ? "index.html" : key] ?? Mime(file)) + "\r\nAccept-Ranges: bytes\r\n";
                    if (partial)
                    {
                        var match = Range.Match(range);
                        string left = match.Groups[1].Value, right = match.Groups[2].Value;
                        if (match.Success && (left != "" || right != "") && size > 0)
                        {
                            lo = left != "" ? Int64.Parse(left, CultureInfo.InvariantCulture) : Math.Max(0, size-Int64.Parse(right, CultureInfo.InvariantCulture));
                            if (left != "" && right != "") hi = Math.Min(hi, Int64.Parse(right, CultureInfo.InvariantCulture));
                        }
                        else lo = size;
                        if (lo > hi) { Headers(stream, "416 Range Not Satisfiable", 0, "Content-Range: bytes */" + size + "\r\n"); return; }
                        extra += "Content-Range: bytes " + lo + "-" + hi + "/" + size + "\r\n";
                    }
                    long remaining = hi-lo+1;
                    Headers(stream, partial ? "206 Partial Content" : "200 OK", remaining, extra);
                    if (head) return;
                    body.Position = lo;
                    byte[] chunk = new byte[65536];
                    while (remaining > 0)
                    {
                        int n = body.Read(chunk, 0, (int)Math.Min(chunk.Length, remaining));
                        if (n <= 0) break;
                        stream.Write(chunk, 0, n);
                        remaining -= n;
                    }
                }
            }
        }
    }

    public static int Run(string root, System.Collections.Hashtable types)
    {
        string prefix = Environment.GetEnvironmentVariable("HIME_BASE") ?? "/";
        if (!Regex.IsMatch(prefix, @"^/(?:[a-zA-Z0-9_-]+/)*$")) throw new ArgumentException("HIME_BASE doit ressembler a / ou /mon-depot/.");
        var assets = Inventory(root);
        var listener = Listen(root);
        var hostPort = Host + ":" + ((IPEndPoint)listener.LocalEndpoint).Port;
        string url = "http://" + hostPort + prefix;
        Console.WriteLine("Hime - " + url + "\nGarde cette fenetre ouverte. Ctrl+C pour arreter.");
        if (Environment.GetEnvironmentVariable("HIME_NO_BROWSER") != "1")
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception) { Console.WriteLine("Ouvre l'adresse affichee dans ton navigateur."); }
        }
        bool stopping = false;
        ConsoleCancelEventHandler stop = delegate(object sender, ConsoleCancelEventArgs e) { e.Cancel = true; stopping = true; listener.Stop(); };
        Console.CancelKeyPress += stop;
        try
        {
            while (!stopping)
            {
                TcpClient client = listener.AcceptTcpClient();
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try { Serve(client, hostPort, prefix, assets, types); }
                    catch (IOException) { client.Close(); }
                    catch (SocketException) { client.Close(); }
                    catch (ObjectDisposedException) { client.Close(); }
                    catch (UnauthorizedAccessException) { client.Close(); }
                });
            }
        }
        catch (SocketException) { if (!stopping) throw; }
        finally { listener.Stop(); Console.CancelKeyPress -= stop; }
        return 0;
    }
}
