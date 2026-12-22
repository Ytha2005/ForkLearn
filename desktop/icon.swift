import Cocoa
let out=URL(fileURLWithPath:CommandLine.arguments[1])
for n in [16,32,128,256,512] {
    for scale in [1,2] {
        let size=CGFloat(n*scale)
        let image=NSImage(size:NSSize(width:size,height:size))
        image.lockFocus()
        let transform=NSAffineTransform()
        transform.scale(by:size/1024)
        transform.concat()
        let rect=NSRect(x:94,y:94,width:836,height:836)
        let bg=NSBezierPath(roundedRect:rect,xRadius:196,yRadius:196)
        NSGradient(starting:NSColor(srgbRed:0.05,green:0.31,blue:0.25,alpha:1),ending:NSColor(srgbRed:0.11,green:0.51,blue:0.41,alpha:1))!.draw(in:bg,angle:90)
        NSColor.white.set()
        let line=NSBezierPath()
        line.lineWidth=56
        line.move(to:NSPoint(x:348,y:296))
        line.line(to:NSPoint(x:348,y:720))
        line.move(to:NSPoint(x:348,y:358))
        line.curve(to:NSPoint(x:676,y:720),controlPoint1:NSPoint(x:348,y:600),controlPoint2:NSPoint(x:676,y:416))
        line.stroke()
        for (x,y,r) in [(348.0,296.0,81.0),(348,720,81),(676,720,97)] {
            if x==676 { NSColor(srgbRed:0.69,green:0.99,blue:0.77,alpha:1).set() }
            NSBezierPath(ovalIn:NSRect(x:x-r,y:y-r,width:2*r,height:2*r)).fill()
        }
        image.unlockFocus()
        let data=NSBitmapImageRep(data:image.tiffRepresentation!)!.representation(using:.png,properties:[:])!
        let filename="icon_\(n)x\(n)"+(scale==2 ? "@2x":"")+".png"
        try data.write(to:out.appendingPathComponent(filename))
    }
}
