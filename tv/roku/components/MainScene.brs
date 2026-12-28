' Connect TV para Roku: telas de login, canais e player.
' Login direto na API Connect TV (mesmo fluxo do app web): POST /auth, GET /channels?t=, HLS com ?t=.
' Painel (tvconnect.com.br): /api/config (manutencao, canais ocultos, suporte) e /api/telemetry (qualidade).

sub init()
    m.API = "https://tv.cnnct.net.br"
    m.SERVER = "https://tvconnect.com.br"
    m.VER = "roku-" + appVersion()
    m.reg = CreateObject("roRegistrySection", "connect")
    m.user = m.reg.Read("user")
    m.pass = m.reg.Read("pass")
    m.last = m.reg.Read("last")
    m.token = ""
    m.exp = 0
    m.all = invalid      ' lista crua da API
    m.flat = []          ' canais na ordem exibida (para zapear)
    m.sig = ""           ' assinatura da lista exibida (evita redesenhar a toa)
    m.hidden = {}        ' numeros de canais ocultados pelo painel
    m.support = ""
    m.current = -1
    m.retries = 0
    m.pendingLink = invalid
    m.launched = false
    m.blocked = false    ' manutencao ativa
    m.tasks = {}
    m.st = invalid       ' estatisticas da sessao de video

    m.loginGroup = m.top.findNode("loginGroup")
    m.loginButtons = m.top.findNode("loginButtons")
    m.loginError = m.top.findNode("loginError")
    m.spinner = m.top.findNode("spinner")
    m.spinner.poster.uri = "pkg:/images/spinner.png"
    m.status = m.top.findNode("status")
    m.rows = m.top.findNode("rows")
    m.video = m.top.findNode("video")
    m.banner = m.top.findNode("banner")
    m.bannerText = m.top.findNode("bannerText")
    m.bannerTimer = m.top.findNode("bannerTimer")
    m.retryTimer = m.top.findNode("retryTimer")
    m.statsTimer = m.top.findNode("statsTimer")
    m.hint = m.top.findNode("hint")
    m.clock = CreateObject("roTimespan")

    m.loginButtons.observeField("buttonSelected", "onLoginButton")
    m.rows.observeField("rowItemSelected", "onChannelSelected")
    m.video.observeField("state", "onVideoState")
    m.bannerTimer.observeField("fire", "hideBanner")
    m.retryTimer.observeField("fire", "onRetryTimer")
    m.statsTimer.observeField("fire", "onStatsTimer")

    loadConfig()

    if m.user <> "" and m.pass <> ""
        ' abre na hora com a lista guardada; entra e atualiza em segundo plano
        cached = ReadAsciiFile("cachefs:/channels.json")
        if cached <> "" then data = ParseJson(cached) else data = invalid
        if Type(data) = "roArray" and data.Count() > 0
            m.all = data
            if buildRows()
                showChannels()
                focusUid(m.last)
            end if
        end if
        if not m.rows.visible then busy("Entrando...")
        doLogin("channels")
    else
        showLogin("")
    end if
end sub

function appVersion() as String
    a = CreateObject("roAppInfo")
    return a.GetVersion()
end function

' ---------- tarefas HTTP ----------
function runTask(req as Object, cb as String) as Object
    t = CreateObject("roSGNode", "ApiTask")
    t.request = req
    t.observeField("response", cb)
    t.control = "run"
    m.tasks[req.action] = t   ' mantem a referencia viva ate responder
    return t
end function

' ---------- telas ----------
sub showLogin(err as String)
    busy("")
    m.rows.visible = false
    m.video.visible = false
    m.hint.text = ""
    u = "Usuário: "
    if m.user <> "" then u = u + m.user else u = u + "(toque para digitar)"
    p = "Senha: "
    if m.pass <> "" then p = p + "••••••" else p = p + "(toque para digitar)"
    m.loginButtons.buttons = [u, p, "Entrar"]
    if err <> "" and m.support <> "" then err = err + "   Suporte: " + m.support
    m.loginError.text = err
    m.loginGroup.visible = true
    m.loginButtons.setFocus(true)
    launchComplete()
end sub

sub showChannels()
    busy("")
    m.loginGroup.visible = false
    m.video.visible = false
    m.rows.visible = true
    m.hint.text = "OK assistir   ·   * sair da conta"
    m.rows.setFocus(true)
    launchComplete()
end sub

sub busy(text as String)
    m.status.text = text
    m.spinner.visible = (text <> "")
    if text <> "" then m.spinner.control = "start" else m.spinner.control = "stop"
end sub

sub launchComplete()
    if not m.launched
        m.launched = true
        m.top.signalBeacon("AppLaunchComplete")
    end if
end sub

' ---------- login ----------
sub onLoginButton()
    i = m.loginButtons.buttonSelected
    if i = 0
        openKeyboard("Usuário", m.user, false, "onUserEntered")
    else if i = 1
        openKeyboard("Senha", "", true, "onPassEntered")
    else
        if m.user = "" or m.pass = ""
            showLogin("Digite usuário e senha.")
            m.loginButtons.focusButton = 0
            return
        end if
        m.loginGroup.visible = false
        busy("Entrando...")
        doLogin("channels")
    end if
end sub

sub openKeyboard(title as String, text as String, secure as Boolean, cb as String)
    kb = CreateObject("roSGNode", "StandardKeyboardDialog")
    kb.title = title
    kb.text = text
    kb.buttons = ["OK", "Cancelar"]
    if secure then kb.textEditBox.secureMode = true
    kb.observeField("buttonSelected", cb)
    m.kb = kb
    m.top.dialog = kb
end sub

sub onUserEntered()
    if m.kb.buttonSelected = 0 then m.user = m.kb.text.Trim()
    closeKeyboard(1)
end sub

sub onPassEntered()
    if m.kb.buttonSelected = 0 then m.pass = m.kb.text
    closeKeyboard(2)
end sub

sub closeKeyboard(nextButton as Integer)
    m.kb.close = true
    m.kb = invalid
    showLogin("")
    m.loginButtons.focusButton = nextButton
end sub

' after = "channels" (carregar lista) ou "play" (tocar m.current)
sub doLogin(after as String)
    m.after = after
    runTask({ action: "login", base: m.API, user: m.user, pass: m.pass }, "onLoginResponse")
end sub

sub onLoginResponse()
    r = m.tasks.login.response
    if r.code = 200 and r.data <> invalid and r.data.token <> invalid
        m.token = r.data.token
        life = 18000
        if r.data.lifetime <> invalid then life = r.data.lifetime
        m.exp = nowS() + life - 120
        m.reg.Write("user", m.user)
        m.reg.Write("pass", m.pass)
        m.reg.Flush()
        if m.after = "play" then startVideo() else loadChannels()
    else if r.code = 401 or r.code = 403
        m.pass = ""
        m.reg.Delete("pass")
        m.reg.Flush()
        stopVideo(false)
        showLogin("Usuário ou senha inválidos.")
    else if m.after = "play"
        playFailed()
    else if m.rows.visible
        ' sem rede: segue com a lista guardada; tenta entrar de novo ao tocar
    else if r.code = 0
        showLogin("Sem conexão. Verifique a internet da sua Roku.")
    else
        showLogin("Serviço indisponível (" + r.code.ToStr() + "). Tente novamente.")
    end if
end sub

function asText(v as Dynamic) as String
    if v = invalid then return ""
    t = Type(v)
    if t = "roString" or t = "String" then return v
    if t = "roFloat" or t = "Float" or t = "roDouble" or t = "Double" then return Int(v).ToStr()
    return v.ToStr()
end function

function nowS() as Integer
    d = CreateObject("roDateTime")
    return d.AsSeconds()
end function

' ---------- canais ----------
sub loadChannels()
    if not m.rows.visible then busy("Carregando canais...")
    runTask({ action: "channels", base: m.API, token: m.token }, "onChannels")
end sub

sub onChannels()
    r = m.tasks.channels.response
    if r.code = 401
        doLogin("channels")
        return
    end if
    if r.code <> 200 or Type(r.data) <> "roArray"
        if not m.rows.visible then showLogin("Não foi possível carregar os canais (" + r.code.ToStr() + ").")
        return
    end if
    m.all = r.data
    firstTime = not m.rows.visible
    if not buildRows()
        showLogin("Nenhum canal disponível nesta conta.")
        return
    end if
    if firstTime
        showChannels()
        focusUid(m.last)
    end if
    if m.pendingLink <> invalid
        link = m.pendingLink
        m.pendingLink = invalid
        playById(link)
    end if
end sub

function ratingOf(c as Object) as Float
    t = Type(c.rating)
    if t = "roString" or t = "String" then return Val(c.rating)
    if c.rating <> invalid then return c.rating
    return 0
end function

' monta as linhas a partir de m.all; devolve false se nao sobrou canal
function buildRows() as Boolean
    if m.all = invalid then return false
    groups = {}
    order = []
    sig = ""
    for each c in m.all
        st = c.status
        g = "Connect TV"
        if c.categories_names <> invalid and c.categories_names.Count() > 0 and c.categories_names[0].name <> invalid then g = c.categories_names[0].name
        num = asText(c.number)
        ' so canais ligados, com HLS, sem conteudo adulto (politica da loja) e nao ocultados no painel
        if (st = invalid or st = "on") and c.hls <> invalid and g <> "Adultos" and ratingOf(c) < 18 and not m.hidden.DoesExist(num)
            if groups[g] = invalid
                groups[g] = []
                order.Push(g)
            end if
            groups[g].Push(c)
            sig = sig + c.uid + c.hls + "|"
        end if
    end for
    if sig = "" then return false
    if sig = m.sig then return true

    ' guarda o canal em foco para nao perder a posicao ao redesenhar
    keep = invalid
    if m.rows.content <> invalid
        f = m.rows.rowItemFocused
        if f <> invalid and f.Count() = 2
            row = m.rows.content.getChild(f[0])
            if row <> invalid and row.getChild(f[1]) <> invalid then keep = row.getChild(f[1]).id
        end if
    end if
    playing = invalid
    if m.current >= 0 and m.current < m.flat.Count() then playing = m.flat[m.current].id

    root = CreateObject("roSGNode", "ContentNode")
    m.flat = []
    for each g in order
        row = root.CreateChild("ContentNode")
        row.title = g
        for each c in groups[g]
            it = row.CreateChild("ContentNode")
            it.title = c.name
            it.id = c.uid
            logo = ""
            if c.logo <> invalid and c.logo <> ""
                if Left(c.logo, 4) = "http" then logo = c.logo else logo = m.API + c.logo
            end if
            it.HDPosterUrl = logo
            num = asText(c.number)
            it.addFields({ number: num, hls: c.hls })
            m.flat.Push(it)
        end for
    end for
    m.sig = sig
    m.rows.content = root
    m.current = indexOf(playing)
    if keep <> invalid then focusUid(keep)
    return true
end function

function indexOf(uid as Dynamic) as Integer
    if uid = invalid or uid = "" then return -1
    for i = 0 to m.flat.Count() - 1
        if m.flat[i].id = uid then return i
    end for
    return -1
end function

sub focusUid(uid as Dynamic)
    if uid = invalid or uid = "" or m.rows.content = invalid then return
    root = m.rows.content
    for r = 0 to root.getChildCount() - 1
        row = root.getChild(r)
        for k = 0 to row.getChildCount() - 1
            if row.getChild(k).id = uid
                m.rows.jumpToRowItem = [r, k]
                return
            end if
        end for
    end for
end sub

sub onChannelSelected()
    sel = m.rows.rowItemSelected
    item = m.rows.content.getChild(sel[0]).getChild(sel[1])
    playById(item.id)
end sub

sub playById(uid as String)
    i = indexOf(uid)
    if i >= 0 then play(i)
end sub

' ---------- painel: configuracao remota ----------
sub loadConfig()
    runTask({ action: "get", url: m.SERVER + "/api/config?plat=roku", timeout: 8000 }, "onConfig")
end sub

sub onConfig()
    r = m.tasks.get.response
    if r.code <> 200 or Type(r.data) <> "roAssociativeArray" then return
    c = r.data
    if c.support <> invalid then m.support = c.support
    h = {}
    if Type(c.hidden) = "roArray"
        for each n in c.hidden
            h[asText(n)] = true
        end for
    end if
    if FormatJson(h) <> FormatJson(m.hidden)
        m.hidden = h
        if m.all <> invalid
            buildRows()
            if m.video.visible and m.current < 0 then stopVideo(false)
        end if
    end if
    mt = c.maintenance
    if mt <> invalid and mt.active = true
        text = "Voltamos em instantes."
        if mt.text <> invalid and mt.text <> "" then text = mt.text
        showMaintenance(text)
    else if m.blocked
        m.blocked = false
        m.top.dialog = invalid
    end if
end sub

sub showMaintenance(text as String)
    m.blocked = true
    stopVideo(false)
    d = CreateObject("roSGNode", "StandardMessageDialog")
    d.title = "Em manutenção"
    d.message = [text]
    d.buttons = ["Tentar de novo"]
    d.observeField("buttonSelected", "onMaintenanceRetry")
    m.top.dialog = d
end sub

sub onMaintenanceRetry()
    loadConfig()
end sub

' ---------- player ----------
sub play(i as Integer)
    if m.blocked then return
    flushStats(false)
    m.current = i
    m.retries = 0
    m.reg.Write("last", m.flat[i].id)
    m.reg.Flush()
    m.last = m.flat[i].id
    if m.token = "" or nowS() > m.exp
        busy("Entrando...")
        doLogin("play")
    else
        startVideo()
    end if
end sub

sub startVideo()
    busy("")
    flushStats(false)
    if m.current < 0 then return
    c = m.flat[m.current]
    sep = "?"
    if Instr(1, c.hls, "?") > 0 then sep = "&"
    x = CreateObject("roUrlTransfer")
    v = CreateObject("roSGNode", "ContentNode")
    v.url = m.API + c.hls + sep + "t=" + x.Escape(m.token)
    v.streamFormat = "hls"
    v.live = true
    v.title = c.title
    m.video.content = v
    m.rows.visible = false
    m.loginGroup.visible = false
    m.hint.text = ""
    m.status.text = ""
    m.video.visible = true
    m.video.control = "play"
    m.video.setFocus(true)
    newStats()
    showBanner()
end sub

sub stopVideo(backToList as Boolean)
    m.retryTimer.control = "stop"
    if m.video.visible or m.st <> invalid then flushStats(false)
    m.video.control = "stop"
    m.video.visible = false
    m.banner.visible = false
    if backToList and m.flat.Count() > 0
        showChannels()
        if m.current >= 0 then focusUid(m.flat[m.current].id)
    end if
end sub

sub onVideoState()
    s = m.video.state
    t = m.clock.TotalMilliseconds()
    st = m.st
    if s = "playing"
        m.retries = 0
        m.status.text = ""
        if st <> invalid
            if st.ttff = invalid then st.ttff = t - st.t0
            if st.stallAt > 0
                st.stallMs = st.stallMs + (t - st.stallAt)
                st.stallAt = 0
            end if
            st.playAt = t
        end if
    else if s = "buffering"
        if st <> invalid and st.ttff <> invalid and st.stallAt = 0
            addWatch(t)
            st.stalls = st.stalls + 1
            st.stallAt = t
        end if
    else if s = "paused" or s = "stopped" or s = "finished"
        if st <> invalid then addWatch(t)
        if s = "finished" and m.video.visible then retryVideo()
    else if s = "error"
        if st <> invalid then addWatch(t)
        retryVideo()
    end if
end sub

' ao vivo cai as vezes: entra de novo (token) e tenta mais algumas vezes antes de desistir
sub retryVideo()
    if not m.video.visible then return
    m.retries = m.retries + 1
    if m.retries = 1
        m.status.text = "Reconectando..."
        doLogin("play")
    else if m.retries <= 3
        m.status.text = "Reconectando..."
        m.retryTimer.duration = m.retries * 2
        m.retryTimer.control = "start"
    else
        playFailed()
    end if
end sub

sub onRetryTimer()
    if m.video.visible then startVideo()
end sub

sub playFailed()
    if m.st <> invalid then m.st.fail = 1
    stopVideo(true)
    msg = "Não foi possível abrir este canal agora."
    if m.support <> "" then msg = msg + " Suporte: " + m.support
    m.status.text = msg
end sub

sub zap(d as Integer)
    n = m.flat.Count()
    if n = 0 then return
    i = (m.current + d + n) mod n
    play(i)
end sub

sub showBanner()
    if m.current < 0 then return
    c = m.flat[m.current]
    t = c.title
    if c.number <> "" then t = c.number + "  " + c.title
    m.bannerText.text = t
    m.banner.visible = true
    m.bannerTimer.control = "stop"
    m.bannerTimer.control = "start"
end sub

sub hideBanner()
    m.banner.visible = false
end sub

' ---------- qualidade (vai para o painel /admin) ----------
sub newStats()
    m.st = { t0: m.clock.TotalMilliseconds(), ttff: invalid, stalls: 0, stallMs: 0, stallAt: 0, playAt: 0, watch: 0, fail: 0, sent: 0 }
    m.statsTimer.control = "start"
end sub

sub addWatch(t as Integer)
    st = m.st
    if st.playAt > 0
        st.watch = st.watch + (t - st.playAt)
        st.playAt = 0
    end if
end sub

sub onStatsTimer()
    flushStats(true)
end sub

' keep=true: envio parcial (sessao continua); false: encerra a sessao
sub flushStats(keep as Boolean)
    st = m.st
    if st = invalid or m.current < 0 or m.current >= m.flat.Count() then return
    t = m.clock.TotalMilliseconds()
    playing = st.playAt > 0
    addWatch(t)
    if playing and keep then st.playAt = t
    stallMs = st.stallMs
    if st.stallAt > 0 then stallMs = stallMs + (t - st.stallAt)
    w = Int(st.watch / 1000)
    if w >= 3 or st.fail = 1
        c = m.flat[m.current]
        ttff = invalid
        if st.ttff <> invalid and st.sent = 0 then ttff = st.ttff
        bw = 0
        info = m.video.streamInfo
        if info <> invalid and info.measuredBitrate <> invalid then bw = info.measuredBitrate
        body = FormatJson({ user: m.user, ch: c.id, name: c.title, dev: "tv", plat: "roku", ttff: ttff, stalls: st.stalls, stallMs: stallMs, sw: 0, watch: w, bw: bw, net: "", fail: st.fail, v: m.VER })
        runTask({ action: "post", url: m.SERVER + "/api/telemetry", body: body, timeout: 8000 }, "onTelemetry")
        st.sent = 1
        st.watch = 0
        st.stalls = 0
        st.stallMs = 0
        if st.stallAt > 0 then st.stallAt = t
        st.fail = 0
    end if
    if not keep
        m.st = invalid
        m.statsTimer.control = "stop"
    end if
end sub

sub onTelemetry()
end sub

' ---------- deep link ----------
sub onDeepLink()
    dl = m.top.deepLink
    if dl = invalid or dl.contentId = invalid then return
    if m.flat.Count() > 0 then playById(dl.contentId) else m.pendingLink = dl.contentId
end sub

' ---------- sair da conta ----------
sub askLogout()
    d = CreateObject("roSGNode", "StandardMessageDialog")
    d.title = "Sair da conta?"
    d.message = ["Você precisará digitar usuário e senha de novo."]
    d.buttons = ["Sair da conta", "Cancelar"]
    d.observeField("buttonSelected", "onLogoutAnswer")
    m.dlg = d
    m.top.dialog = d
end sub

sub onLogoutAnswer()
    choice = m.dlg.buttonSelected
    m.dlg.close = true
    if choice = 0
        m.reg.Delete("pass")
        m.reg.Delete("last")
        m.reg.Flush()
        DeleteFile("cachefs:/channels.json")
        m.pass = ""
        m.token = ""
        m.all = invalid
        m.flat = []
        m.sig = ""
        m.current = -1
        m.rows.content = invalid
        showLogin("")
    else
        m.rows.setFocus(true)
    end if
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if m.video.visible
        if key = "back"
            stopVideo(true)
            return true
        else if key = "up"
            zap(1)
            return true
        else if key = "down"
            zap(-1)
            return true
        else if key = "OK" or key = "left" or key = "right"
            showBanner()
            return false
        end if
        return false
    end if
    if m.rows.visible and key = "options"
        askLogout()
        return true
    end if
    return false
end function
