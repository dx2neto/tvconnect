sub onContent()
    c = m.top.itemContent
    if c = invalid then return
    label = c.title
    if c.number <> invalid and c.number <> "" then label = c.number + "  " + c.title
    m.top.findNode("name").text = label
    m.top.findNode("logo").uri = c.HDPosterUrl
end sub

sub onFocus()
    p = m.top.focusPercent
    card = m.top.findNode("card")
    if p > 0.5 then card.color = "#1C3D7A" else card.color = "#0E1A3A"
end sub
