' Connect TV para Roku: ponto de entrada.
sub Main(args as Dynamic)
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.SetMessagePort(port)
    scene = screen.CreateScene("MainScene")
    screen.Show()

    ' deep link no lancamento (contentId = uid do canal)
    if args <> invalid and args.contentId <> invalid and args.contentId <> ""
        scene.deepLink = { contentId: args.contentId, mediaType: args.mediaType }
    end if

    input = CreateObject("roInput")
    input.SetMessagePort(port)

    while true
        msg = Wait(0, port)
        t = Type(msg)
        if t = "roSGScreenEvent"
            if msg.IsScreenClosed() then return
        else if t = "roInputEvent"
            if msg.IsInput()
                info = msg.GetInfo()
                if info.contentId <> invalid
                    scene.deepLink = { contentId: info.contentId, mediaType: info.mediaType }
                end if
            end if
        end if
    end while
end sub
