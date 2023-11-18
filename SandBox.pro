QT += core gui widgets sql

CONFIG += c++17

SOURCES += \
    data.cpp \
    main.cpp \
    mainwindow.cpp \
    missionselection.cpp \
    parametercheck.cpp \
    tool.cpp

HEADERS += \
    data.h \
    mainwindow.h \
    missionselection.h \
    parametercheck.h \
    tool.h

FORMS += \
    mainwindow.ui \
    missionselection.ui \
    parametercheck.ui

DESTDIR = $$PWD/bin
