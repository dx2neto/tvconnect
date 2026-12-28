' Chamadas HTTP a API Connect TV (rodam fora da thread de interface).
sub init()
    m.top.functionName = "doRequest"
end sub

sub doRequest()
    req = m.top.request
    m.timeout = 20000
    if req.timeout <> invalid then m.timeout = req.timeout
    base = req.base
    out = { action: req.action, code: 0, data: invalid }
    if req.action = "login"
        body = FormatJson({ username: req.user, password: req.pass, location: { latitude: invalid, longitude: invalid } })
        r = http("POST", base + "/auth", body)
    else if req.action = "channels"
        x = CreateObject("roUrlTransfer")
        r = http("GET", base + "/channels?t=" + x.Escape(req.token), "")
        ' guarda a lista para a proxima abertura ser instantanea
        if r.code = 200 and r.body <> invalid and Len(r.body) > 2 then WriteAsciiFile("cachefs:/channels.json", r.body)
    else if req.action = "get"
        r = http("GET", req.url, "")
    else if req.action = "post"
        r = http("POST", req.url, req.body)
    else
        r = { code: 0, body: "" }
    end if
    out.code = r.code
    if req.action <> "post" and r.body <> invalid and r.body <> "" then out.data = ParseJson(r.body)
    m.top.response = out
end sub

function http(method as String, url as String, body as String) as Object
    x = CreateObject("roUrlTransfer")
    port = CreateObject("roMessagePort")
    x.SetMessagePort(port)
    x.SetUrl(url)
    x.SetCertificatesFile("common:/certs/ca-bundle.crt")
    x.InitClientCertificates()
    x.RetainBodyOnError(true)
    x.AddHeader("accept", "application/json")
    x.AddHeader("x-app-type", "app")
    if method = "POST"
        x.AddHeader("content-type", "application/json")
        ok = x.AsyncPostFromString(body)
    else
        ok = x.AsyncGetToString()
    end if
    if not ok then return { code: 0, body: "" }
    msg = Wait(m.timeout, port)
    if Type(msg) <> "roUrlEvent"
        x.AsyncCancel()
        return { code: 0, body: "" }
    end if
    return { code: msg.GetResponseCode(), body: msg.GetString() }
end function
