QT += core gui widgets sql

CONFIG += c++17

SOURCES += \
    main.cpp \
    mainwindow.cpp \
    mission.cpp \
    missionselection.cpp \
    parametercheck.cpp \
    utility.cpp

HEADERS += \
    mainwindow.h \
    mission.h \
    missionselection.h \
    parametercheck.h \
    utility.h

FORMS += \
    mainwindow.ui \
    missionselection.ui \
    parametercheck.ui

DESTDIR = $$PWD/bin
