' Connect TV para Roku: telas de login, canais e player.
' Login direto na API Connect TV (mesmo fluxo do app web): POST /auth, GET /channels?t=, HLS com ?t=.

sub init()
    m.API = "https://tv.cnnct.net.br"
    m.reg = CreateObject("roRegistrySection", "connect")
    m.user = m.reg.Read("user")
    m.pass = m.reg.Read("pass")
    m.token = ""
    m.exp = 0
    m.flat = []          ' canais na ordem exibida (para zapear)
    m.current = -1
    m.retried = false
    m.pending = invalid  ' acao a fazer depois de um login (ex.: tocar canal)
    m.pendingLink = invalid
    m.launched = false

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
    m.hint = m.top.findNode("hint")

    m.loginButtons.observeField("buttonSelected", "onLoginButton")
    m.rows.observeField("rowItemSelected", "onChannelSelected")
    m.video.observeField("state", "onVideoState")
    m.bannerTimer.observeField("fire", "hideBanner")

    if m.user <> "" and m.pass <> ""
        busy("Entrando...")
        doLogin("channels")
    else
        showLogin("")
    end if
end sub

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
    kb.observeField("wasClosed", "onKeyboardClosed")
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

sub onKeyboardClosed()
    if m.loginGroup.visible then m.loginButtons.setFocus(true)
end sub

' after = "channels" (carregar lista) ou "play" (tocar m.current)
sub doLogin(after as String)
    m.after = after
    t = CreateObject("roSGNode", "ApiTask")
    t.request = { action: "login", base: m.API, user: m.user, pass: m.pass }
    t.observeField("response", "onLoginResponse")
    t.control = "run"
    m.task = t
end sub

sub onLoginResponse()
    r = m.task.response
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
        showLogin("Usuário ou senha inválidos.")
    else if r.code = 0
        showLogin("Sem conexão. Verifique a internet da sua Roku.")
    else
        showLogin("Serviço indisponível (" + r.code.ToStr() + "). Tente novamente.")
    end if
end sub

function nowS() as Integer
    d = CreateObject("roDateTime")
    return d.AsSeconds()
end function

' ---------- canais ----------
sub loadChannels()
    busy("Carregando canais...")
    t = CreateObject("roSGNode", "ApiTask")
    t.request = { action: "channels", base: m.API, token: m.token }
    t.observeField("response", "onChannels")
    t.control = "run"
    m.task = t
end sub

sub onChannels()
    r = m.task.response
    if r.code = 401
        doLogin("channels")
        return
    end if
    if r.code <> 200 or Type(r.data) <> "roArray"
        showLogin("Não foi possível carregar os canais (" + r.code.ToStr() + ").")
        return
    end if

    groups = {}
    order = []
    for each c in r.data
        st = c.status
        rating = 0
        if Type(c.rating) = "roString" or Type(c.rating) = "String"
            rating = Val(c.rating)
        else if c.rating <> invalid
            rating = c.rating
        end if
        g = "Connect TV"
        if c.categories_names <> invalid and c.categories_names.Count() > 0 and c.categories_names[0].name <> invalid then g = c.categories_names[0].name
        ' so canais ligados, com HLS e sem conteudo adulto (politica da loja)
        if (st = invalid or st = "on") and c.hls <> invalid and g <> "Adultos" and rating < 18
            if groups[g] = invalid
                groups[g] = []
                order.Push(g)
            end if
            groups[g].Push(c)
        end if
    end for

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
            num = ""
            if c.number <> invalid then num = c.number.ToStr()
            it.addFields({ number: num, hls: c.hls })
            m.flat.Push(it)
        end for
    end for

    if m.flat.Count() = 0
        showLogin("Nenhum canal disponível nesta conta.")
        return
    end if
    m.rows.content = root
    showChannels()
    if m.pendingLink <> invalid
        link = m.pendingLink
        m.pendingLink = invalid
        playById(link)
    end if
end sub

sub onChannelSelected()
    sel = m.rows.rowItemSelected
    item = m.rows.content.getChild(sel[0]).getChild(sel[1])
    playById(item.id)
end sub

sub playById(uid as String)
    for i = 0 to m.flat.Count() - 1
        if m.flat[i].id = uid
            play(i)
            return
        end if
    end for
end sub

' ---------- player ----------
sub play(i as Integer)
    m.current = i
    m.retried = false
    if m.token = "" or nowS() > m.exp
        busy("Entrando...")
        doLogin("play")
    else
        startVideo()
    end if
end sub

sub startVideo()
    busy("")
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
    m.video.visible = true
    m.video.control = "play"
    m.video.setFocus(true)
    showBanner()
end sub

sub stopVideo()
    m.video.control = "stop"
    m.video.visible = false
    m.banner.visible = false
    showChannels()
    ' foca no canal que estava tocando
    if m.current >= 0
        uid = m.flat[m.current].id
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
    end if
end sub

sub onVideoState()
    s = m.video.state
    if s = "error"
        if not m.retried
            ' token pode ter vencido: entra de novo e tenta mais uma vez
            m.retried = true
            doLogin("play")
        else
            stopVideo()
            m.status.text = "Não foi possível abrir este canal agora."
        end if
    else if s = "playing"
        m.status.text = ""
    end if
end sub

sub zap(d as Integer)
    n = m.flat.Count()
    if n = 0 then return
    i = (m.current + d + n) mod n
    play(i)
end sub

sub showBanner()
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
        m.reg.Flush()
        m.pass = ""
        m.token = ""
        m.flat = []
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
            stopVideo()
            return true
        else if key = "up"
            zap(1)
            return true
        else if key = "down"
            zap(-1)
            return true
        end if
        return false
    end if
    if m.rows.visible and key = "options"
        askLogout()
        return true
    end if
    return false
end function
