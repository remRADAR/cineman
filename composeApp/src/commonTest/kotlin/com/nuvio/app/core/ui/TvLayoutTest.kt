package com.nuvio.app.core.ui

import kotlin.test.Test
import kotlin.test.assertEquals

class TvLayoutTest {
    @Test
    fun `television wins over width on every viewport`() {
        assertEquals(ShellLayoutClass.Tv, shellLayoutClassFor(320f, isTelevision = true, isDesktop = false))
        assertEquals(ShellLayoutClass.Tv, shellLayoutClassFor(960f, isTelevision = true, isDesktop = false))
        assertEquals(ShellLayoutClass.Tv, shellLayoutClassFor(1920f, isTelevision = true, isDesktop = false))
        assertEquals(ShellLayoutClass.Tv, shellLayoutClassFor(1920f, isTelevision = true, isDesktop = true))
    }

    @Test
    fun `phone tablet and desktop classes are unchanged`() {
        assertEquals(ShellLayoutClass.Phone, shellLayoutClassFor(390f, isTelevision = false, isDesktop = false))
        assertEquals(ShellLayoutClass.Tablet, shellLayoutClassFor(768f, isTelevision = false, isDesktop = false))
        assertEquals(ShellLayoutClass.Tablet, shellLayoutClassFor(600f, isTelevision = false, isDesktop = true))
        assertEquals(ShellLayoutClass.Desktop, shellLayoutClassFor(1024f, isTelevision = false, isDesktop = true))
    }

    @Test
    fun `tv gutter is the 10-foot gutter and other classes use the page ladder`() {
        assertEquals(48f, shellPageGutterFor(ShellLayoutClass.Tv, 1920f).value)
        assertEquals(16f, shellPageGutterFor(ShellLayoutClass.Phone, 390f).value)
        assertEquals(32f, shellPageGutterFor(ShellLayoutClass.Desktop, 1440f).value)
    }
}
